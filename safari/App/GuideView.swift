import SwiftUI

/// With an active subscription: how to turn on the extension, and the state of the subscription
struct GuideView: View {
    let store: SubscriptionStore
    let isExtensionEnabled: Bool?
    @Environment(\.openURL) private var openURL

    var body: some View {
        PageLayout {
            PageTitle("Notefox in Safari")
            Text("Read and write your notes while you browse, without changing app.").font(.notefox(Size.body))
                .fixedSize(horizontal: false, vertical: true)
            if let isExtensionEnabled {
                Notice(kind: isExtensionEnabled ? .success : .info, title: isExtensionEnabled ? "The extension is on" : "The extension is off")
            }
            subscription
        } details: {
            steps
            Text("Do you already have a Notefox account? Sign in from the settings of the extension: you find the notes you have on Firefox, Chrome and Edge.")
                .font(.notefox(Size.small))
                .foregroundStyle(Color.nfTextMuted)
                .fixedSize(horizontal: false, vertical: true)
        } actions: {
            actions
        }
    }

    private var subscription: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Subscription").font(.notefox(Size.body, .bold))
                Text(state).font(.notefox(Size.small)).foregroundStyle(Color.nfTextMuted).fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
            Button("Manage") { openURL(URL(string: "https://apps.apple.com/account/subscriptions")!) }
                .buttonStyle(NotefoxButtonStyle(isSecondary: true, isWide: false))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        #if os(macOS)
        .background(Color.nfBackground, in: .rect(cornerRadius: Size.radius))
        #else
        .background(Color.nfSection, in: .rect(cornerRadius: Size.radius))
        #endif
    }

    private var state: LocalizedStringKey {
        guard let subscription = store.subscription, let expires = subscription.expires else { return "Active" }
        if subscription.state == .trial { return "Free trial until \(expires, format: .day)" }
        return store.willRenew ? "Active, renews on \(expires, format: .day)" : "Active until \(expires, format: .day)"
    }

    private var steps: some View {
        VStack(alignment: .leading, spacing: 14) {
            #if os(macOS)
            step(1, "Open the Safari extensions", "In Safari: Settings, then Extensions")
            step(2, "Turn on Notefox", "Select the box next to Notefox")
            step(3, "Allow all websites", "This is how Notefox recognises the open page and finds its notes. You can also choose only some, with “Edit Websites”.")
            step(4, "Write your first note", "Click the Notefox icon next to the address bar")
            #else
            step(1, "Open the Safari extensions", "Settings, then Apps, Safari, Extensions")
            step(2, "Tap Notefox and turn it on", "Turn on “Allow Extension”")
            step(3, "Allow all websites", "This is how Notefox recognises the open page and finds its notes")
            #endif
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.nfSection, in: .rect(cornerRadius: Size.radius))
    }

    private func step(_ number: Int, _ title: LocalizedStringKey, _ text: LocalizedStringKey) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(verbatim: "\(number).").font(.notefox(Size.body, .heavy)).foregroundStyle(Color.nfAccent)
            VStack(alignment: .leading, spacing: 0) {
                Text(title).font(.notefox(Size.body, .bold))
                Text(text).font(.notefox(Size.small)).foregroundStyle(Color.nfTextMuted)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    private var actions: some View {
        #if os(macOS)
        Button("Open Safari Settings…") { SafariExtension.openSettings() }.buttonStyle(NotefoxButtonStyle())
        #else
        Button("Open Settings") { SafariExtension.openSettings() }.buttonStyle(NotefoxButtonStyle())
        #endif
    }
}
