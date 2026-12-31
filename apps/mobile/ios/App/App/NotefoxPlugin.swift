import Capacitor
import SafariServices
import UIKit

/// What the interface asks to the system: src/native/plugin.ts
@objc(NotefoxPlugin)
final class NotefoxPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "NotefoxPlugin"
    let jsName = "Notefox"
    let pluginMethods: [CAPPluginMethod] = [
        "readValues", "writeValues", "getSecret", "setSecret", "removeSecret", "getShared", "removeShared", "setShareContext", "getSubscription", "buySubscription",
        "restoreSubscription", "manageSubscription", "openAddress", "getSafariExtension", "openSystemSettings", "setTheme",
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private var database: Result<KeyValueDatabase, Error> = .failure(CocoaError(.fileReadUnknown))
    private var store: SubscriptionStore?

    override func load() {
        database = Result { try KeyValueDatabase() }
        // Installed again: the account of the previous time must not come back by itself
        if case .success(let database) = database, database.isNew { try? Keychain.remove() }
        NotificationCenter.default.addObserver(self, selector: #selector(appIsActive), name: UIApplication.didBecomeActiveNotification, object: nil)
        Task { @MainActor in
            let store = SubscriptionStore()
            store.listen { [weak self] in self?.notifyListeners("subscription", data: [:]) }
            self.store = store
        }
    }

    @objc private func appIsActive() {
        if !ShareInbox.notes().isEmpty { notifyListeners("shared", data: [:]) }
    }

    private func answer(_ call: CAPPluginCall, _ action: () throws -> PluginCallResultData) {
        do {
            call.resolve(try action())
        } catch {
            call.reject("\(error)")
        }
    }

    // MARK: Notes and settings

    @objc func readValues(_ call: CAPPluginCall) {
        answer(call) { ["values": try database.get().read(call.getArray("keys", String.self) ?? [])] }
    }

    @objc func writeValues(_ call: CAPPluginCall) {
        answer(call) {
            let values = (call.getObject("set") ?? [:]).compactMapValues { $0 as? String }
            try database.get().write(set: values, remove: call.getArray("remove", String.self) ?? [])
            return [:]
        }
    }

    // MARK: Account

    @objc func getSecret(_ call: CAPPluginCall) {
        answer(call) { ["value": try Keychain.get(call.getString("key", "")) ?? NSNull()] }
    }

    @objc func setSecret(_ call: CAPPluginCall) {
        answer(call) {
            try Keychain.set(call.getString("key", ""), call.getString("value", ""))
            return [:]
        }
    }

    @objc func removeSecret(_ call: CAPPluginCall) {
        answer(call) {
            try Keychain.remove(call.getString("key", ""))
            return [:]
        }
    }

    // MARK: Share

    @objc func getShared(_ call: CAPPluginCall) {
        let items = ShareInbox.notes().map { note -> [String: Any] in
            var item: [String: Any] = ["id": note.id, "title": note.title, "text": note.text, "url": note.url]
            if let saved = note.saved { item["saved"] = ["kind": saved.kind, "color": saved.color, "folder": saved.folder, "tags": saved.tags] }
            return item
        }
        call.resolve(["items": items])
    }

    @objc func removeShared(_ call: CAPPluginCall) {
        ShareInbox.remove(call.getArray("ids", String.self) ?? [])
        call.resolve()
    }

    @objc func setShareContext(_ call: CAPPluginCall) {
        answer(call) {
            try ShareContext.save(call.getString("context", "{}"))
            return [:]
        }
    }

    // MARK: Subscription

    @MainActor private var scene: UIWindowScene? { bridge?.viewController?.view.window?.windowScene }

    @MainActor private func describeSubscription() async -> PluginCallResultData {
        guard let status = await store?.status() else { return ["known": false, "active": false, "inTrial": false, "willRenew": false, "trialAvailable": false] }
        return [
            "known": status.isKnown,
            "active": status.subscription.state.isUnlocked,
            "expires": status.subscription.expires.map { $0.timeIntervalSince1970 * 1000 } ?? NSNull(),
            "inTrial": status.subscription.state == .trial,
            "willRenew": status.willRenew,
            "trialAvailable": status.isTrialAvailable,
            "price": status.price ?? NSNull(),
        ]
    }

    @objc func getSubscription(_ call: CAPPluginCall) {
        Task { @MainActor in call.resolve(await describeSubscription()) }
    }

    @objc func buySubscription(_ call: CAPPluginCall) {
        Task { @MainActor in call.resolve(["result": await store?.buy(in: scene).rawValue ?? "failed"]) }
    }

    @objc func restoreSubscription(_ call: CAPPluginCall) {
        Task { @MainActor in
            await store?.restore()
            call.resolve(await describeSubscription())
        }
    }

    @objc func manageSubscription(_ call: CAPPluginCall) {
        Task { @MainActor in
            await store?.manage(in: scene)
            call.resolve()
        }
    }

    // MARK: System

    @objc func openAddress(_ call: CAPPluginCall) {
        guard let url = URL(string: call.getString("url", "")), ["http", "https", "mailto", "tel"].contains(url.scheme?.lowercased()) else {
            call.reject("Address not valid")
            return
        }
        Task { @MainActor in
            if await UIApplication.shared.open(url) { call.resolve() } else { call.reject("Address not opened") }
        }
    }

    private var safariExtension: String { (Bundle.main.bundleIdentifier ?? "") + ".Extension" }

    @objc func getSafariExtension(_ call: CAPPluginCall) {
        guard #available(iOS 26.2, *) else {
            call.resolve(["enabled": NSNull()])
            return
        }
        Task {
            let state = try? await SFSafariExtensionManager.stateOfExtension(withIdentifier: safariExtension)
            call.resolve(["enabled": state?.isEnabled ?? NSNull()])
        }
    }

    @objc func setTheme(_ call: CAPPluginCall) {
        let theme = call.getString("theme")
        DispatchQueue.main.async { [weak self] in
            self?.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = theme == "dark" ? .dark : theme == "light" ? .light : .unspecified
            call.resolve()
        }
    }

    @objc func openSystemSettings(_ call: CAPPluginCall) {
        Task { @MainActor in
            if #available(iOS 26.2, *) {
                try? await SFSafariSettings.openExtensionsSettings(forIdentifiers: [safariExtension])
            } else if let url = URL(string: UIApplication.openSettingsURLString) {
                await UIApplication.shared.open(url)
            }
            call.resolve()
        }
    }
}
