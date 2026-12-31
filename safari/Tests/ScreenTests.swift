import SwiftUI
import XCTest
@testable import Notefox

/// Draws the screens of the app on the Mac in every state of the subscription, in both languages and themes.
/// Without StoreKit: on the Mac its local configuration did not answer to an app signed only locally.
/// The images are written only when SCREENS_FOLDER is set (inside the container of the app, which is sandboxed).
@MainActor
final class ScreenTests: XCTestCase {
    func testScreens() throws {
        for language in ["en", "it"] { try drawScreens(language) }
    }

    private func drawScreens(_ language: String) throws {
        let isItalian = language == "it"
        let offer = SubscriptionStore.Offer(name: isItalian ? "Notefox, un anno" : "Notefox, one year", price: isItalian ? "0,99 €" : "€0.99", trialDays: 7)
        let expires = Date.now.addingTimeInterval(7 * 86400)
        try draw(PaywallView(store: SubscriptionStore(subscription: .missing, offer: offer, isTrialAvailable: true)), "trial-available", language)
        try draw(PaywallView(store: SubscriptionStore(subscription: .missing, offer: offer)), "trial-used", language)
        try draw(PaywallView(store: SubscriptionStore(subscription: Subscription(state: .expired, expires: .now), offer: offer)), "expired", language)
        try draw(PaywallView(store: SubscriptionStore(subscription: .missing, offer: nil)), "no-store", language)

        let trial = SubscriptionStore(subscription: Subscription(state: .trial, expires: expires), offer: offer)
        try draw(GuideView(store: trial, isExtensionEnabled: false), "guide-off", language)
        try draw(GuideView(store: trial, isExtensionEnabled: true), "guide-on", language)
    }

    private func draw(_ view: some View, _ name: String, _ language: String) throws {
        for theme in [NSAppearance.Name.aqua, .darkAqua] {
            let host = NSHostingView(rootView: view
                .frame(width: 900, height: 600)
                .background(Color.nfBackground)
                .foregroundStyle(Color.nfText)
                .environment(\.locale, Locale(identifier: language)))
            host.appearance = NSAppearance(named: theme)
            host.frame = CGRect(x: 0, y: 0, width: 900, height: 600)
            let window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.appearance = host.appearance
            window.contentView = host
            host.layoutSubtreeIfNeeded()

            guard let folder = ProcessInfo.processInfo.environment["SCREENS_FOLDER"] else { continue }
            let image = try XCTUnwrap(host.bitmapImageRepForCachingDisplay(in: host.bounds))
            host.cacheDisplay(in: host.bounds, to: image)
            let url = URL.temporaryDirectory.appending(path: folder)
            try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
            let file = url.appending(path: "\(name)-\(language)-\(theme == .aqua ? "light" : "dark").png")
            try XCTUnwrap(image.representation(using: .png, properties: [:])).write(to: file)
            print("SCREEN", file.path)
        }
    }
}
