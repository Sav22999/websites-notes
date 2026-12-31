import Observation
import SafariServices
#if os(iOS)
import UIKit
#else
import AppKit
#endif

/// Whether the extension is on in Safari, and the way to its settings
@MainActor @Observable
final class SafariExtension {
    /// nil when the system does not say it (before iOS 26.2)
    private(set) var isEnabled: Bool?

    static let identifier = (Bundle.main.bundleIdentifier ?? "") + ".Extension"

    /// The question to Safari: the tests put their own answer here
    @ObservationIgnored var readState: () async -> Bool? = {
        #if os(macOS)
        return try? await SFSafariExtensionManager.stateOfSafariExtension(withIdentifier: SafariExtension.identifier).isEnabled
        #else
        guard #available(iOS 26.2, *) else { return nil }
        return try? await SFSafariExtensionManager.stateOfExtension(withIdentifier: SafariExtension.identifier).isEnabled
        #endif
    }

    func refresh() async {
        isEnabled = await readState()
    }

    /// Safari does not tell the app when the extension is turned on: it has to be asked again
    func waitUntilEnabled(checkingEvery interval: Duration = .seconds(2)) async {
        while isEnabled != true, !Task.isCancelled {
            await refresh()
            try? await Task.sleep(for: interval)
        }
    }

    static func openSettings() {
        #if os(macOS)
        SFSafariApplication.showPreferencesForExtension(withIdentifier: identifier) { _ in }
        #else
        Task {
            if #available(iOS 26.2, *) {
                try? await SFSafariSettings.openExtensionsSettings(forIdentifiers: [identifier])
            } else if let url = URL(string: UIApplication.openSettingsURLString) {
                await UIApplication.shared.open(url)
            }
        }
        #endif
    }
}
