import SwiftUI

@main
struct NotefoxApp: App {
    @State private var store = SubscriptionStore()
    @State private var safari = SafariExtension()

    var body: some Scene {
        #if os(macOS)
        Window("Notefox", id: "main") {
            // 900x600 with the title bar, which is over the content: without it the content would leave an empty strip
            MainView(store: store, safari: safari)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .ignoresSafeArea()
                .frame(width: 900, height: 568)
        }
        .windowStyle(.hiddenTitleBar)
        .windowResizability(.contentSize)
        #else
        WindowGroup {
            MainView(store: store, safari: safari)
        }
        #endif
    }
}

struct MainView: View {
    let store: SubscriptionStore
    let safari: SafariExtension
    #if os(iOS)
    @Environment(\.scenePhase) private var scenePhase
    #endif

    var body: some View {
        Group {
            switch store.subscription {
            case nil:
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            case let subscription? where subscription.state.isUnlocked:
                GuideView(store: store, isExtensionEnabled: safari.isEnabled)
            default:
                PaywallView(store: store)
            }
        }
        .background(Color.nfBackground)
        .foregroundStyle(Color.nfText)
        .task { await store.start() }
        #if os(macOS)
        // On the Mac scenePhase does not change when another app comes in front
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in refresh() }
        // The window can also stay open next to Safari, while the extension is turned on there
        .task(id: safari.isEnabled) { await safari.waitUntilEnabled() }
        #else
        .task { await safari.refresh() }
        .onChange(of: scenePhase) {
            if scenePhase == .active { refresh() }
        }
        #endif
    }

    private func refresh() {
        Task {
            await store.refresh()
            await safari.refresh()
        }
    }
}
