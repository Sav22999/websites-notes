import Foundation
import SafariServices
import os

/// Answers js/license.js: {type: "subscription-status"} -> {state, expires, app}
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    private static let log = Logger(subsystem: "eu.notefox.app", category: "extension")

    func beginRequest(with context: NSExtensionContext) {
        let request = context.inputItems.first as? NSExtensionItem
        let message = request?.userInfo?[SFExtensionMessageKey] as? [String: Any]

        guard message?["type"] as? String == "subscription-status" else {
            context.completeRequest(returningItems: nil)
            return
        }

        nonisolated(unsafe) let context = context
        Task {
            let subscription = await Self.currentSubscription()
            Self.log.info("Subscription: \(subscription.state.rawValue, privacy: .public)")

            var answer: [String: Any] = ["state": subscription.state.rawValue]
            // milliseconds, as in Date.now()
            if let expires = subscription.expires { answer["expires"] = expires.timeIntervalSince1970 * 1000 }
            if let app = Self.appName { answer["app"] = app }

            let response = NSExtensionItem()
            response.userInfo = [SFExtensionMessageKey: answer]
            context.completeRequest(returningItems: [response])
        }
    }

    private static func currentSubscription() async -> Subscription {
        let subscription = await Subscription.fromStoreKit()
        // The app may know about a purchase that this process does not see yet
        if subscription.state == .none, let shared = SharedSubscription.load() { return shared }
        return subscription
    }

    /// The name of the app which contains this extension, as the person sees it
    private static var appName: String? {
        var url = Bundle.main.bundleURL
        while url.pathExtension != "app" {
            guard url.pathComponents.count > 1 else { return nil }
            url.deleteLastPathComponent()
        }
        guard let app = Bundle(url: url) else { return nil }
        let key = "CFBundleDisplayName"
        return app.localizedInfoDictionary?[key] as? String ?? app.infoDictionary?[key] as? String
    }
}
