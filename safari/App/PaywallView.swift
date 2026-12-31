import StoreKit
import SwiftUI

/// Without an active subscription: free trial, subscription, or renewal of an expired one.
/// The texts are the ones of the mobile app.
struct PaywallView: View {
    let store: SubscriptionStore

    private var isExpired: Bool { store.subscription?.state == .expired }
    private var hasTrial: Bool { !isExpired && store.isTrialAvailable }

    var body: some View {
        PageLayout {
            PageTitle(isExpired ? "Your subscription has expired" : hasTrial ? "Try all of Notefox" : "Subscribe to use Notefox")
            price
            if isExpired {
                expiredText
            } else if !hasTrial, store.offer != nil {
                Text("You have already used the 7 days of trial. With the subscription you have all of Notefox.").font(.notefox(Size.body))
            }
        } details: {
            VStack(alignment: .leading, spacing: 16) {
                if hasTrial, let days = store.offer?.trialDays {
                    point("check", "Start for free today", "You have all of Notefox for \(days) days")
                    point("clock", "First charge on \(day(after: days), format: .day)", "If you cancel by \(day(after: days - 1), format: .day) you pay nothing")
                }
                point("phone", "One subscription", "iPhone, iPad and Safari extension, on Mac too")
            }
            account
        } actions: {
            actions
        }
    }

    /// The yearly price is always larger than the trial
    @ViewBuilder private var price: some View {
        if let offer = store.offer {
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: offer.name).font(.notefox(Size.body, .bold)).padding(.bottom, 8)
                if hasTrial, let days = offer.trialDays { Text("\(days) days free, then").font(.notefox(Size.offer, .bold)) }
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(verbatim: offer.price).font(.notefox(Size.price, .heavy))
                    Text("a year").font(.notefox(Size.offer))
                }
                .lineLimit(1)
                .minimumScaleFactor(0.5)
            }
            .accessibilityElement(children: .combine)
        }
    }

    private var expiredText: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let expires = store.subscription?.expires { Text("It expired on \(expires, format: .day).") }
            Text("Your notes are still in Safari: renew to open them again.")
            Text("You can also take them away without renewing: open Notefox in Safari and choose “Export my notes”.")
        }
        .font(.notefox(Size.body))
        .fixedSize(horizontal: false, vertical: true)
    }

    private func day(after days: Int) -> Date {
        Calendar.current.date(byAdding: .day, value: days, to: .now) ?? .now
    }

    private func point(_ icon: String, _ title: LocalizedStringKey, _ text: LocalizedStringKey) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Icon(icon).foregroundStyle(Color.nfIconAccent)
            VStack(alignment: .leading, spacing: 0) {
                Text(title).font(.notefox(Size.body, .bold))
                Text(text).font(.notefox(Size.small)).foregroundStyle(Color.nfTextMuted)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    private var account: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("The Notefox account is optional").font(.notefox(Size.small, .bold))
            Text("Your Apple account is enough to subscribe.").font(.notefox(Size.small))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.nfSection, in: .rect(cornerRadius: Size.radius))
        .accessibilityElement(children: .combine)
    }

    private var actions: some View {
        VStack(spacing: 10) {
            if let message = store.message {
                Notice(kind: message.kind, title: message.title, text: message.text)
            } else if store.offer == nil {
                Notice(kind: .warning, title: "The App Store does not answer", text: "Check the connection and try again.")
            }

            if let offer = store.offer {
                Button {
                    Task { await store.subscribe() }
                } label: {
                    if store.isBusy {
                        Text("Please wait…")
                    } else if isExpired {
                        Text("Renew for \(offer.price) a year")
                    } else if hasTrial {
                        Text("Start the free trial")
                    } else {
                        Text("Subscribe for \(offer.price) a year")
                    }
                }
                .buttonStyle(NotefoxButtonStyle())
            } else {
                // Without the price of the store nothing can be sold
                Button("Try again") { Task { await store.refresh() } }.buttonStyle(NotefoxButtonStyle())
            }
            Button("Restore purchases") { Task { await store.restore() } }.buttonStyle(NotefoxButtonStyle(isSecondary: true))

            if let offer = store.offer {
                Group {
                    if hasTrial {
                        Text("After the trial it renews by itself every year at \(offer.price). You can cancel at any time in the App Store settings.")
                    } else {
                        Text("It renews by itself every year at \(offer.price). You can cancel at any time in the App Store settings.")
                    }
                }
                .font(.notefox(Size.caption))
                .foregroundStyle(Color.nfTextMuted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            }

            HStack(spacing: 24) {
                Link("Terms", destination: URL(string: "https://www.notefox.eu/terms/")!)
                Link("Privacy", destination: URL(string: "https://www.notefox.eu/privacy/")!)
            }
            .buttonStyle(.plain)
            .font(.notefox(Size.caption))
            .underline()
            .foregroundStyle(Color.nfAccent)
            .frame(minHeight: 32)
        }
        .disabled(store.isBusy)
    }
}

extension FormatStyle where Self == Date.FormatStyle {
    /// 7 January 2027
    static var day: Date.FormatStyle { .dateTime.day().month(.wide).year() }
}
