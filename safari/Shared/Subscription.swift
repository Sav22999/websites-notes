import Foundation
import StoreKit

/// What the extension needs to know about the subscription.
enum SubscriptionState: String, Codable, Sendable {
    /// Free trial in progress: everything works.
    case trial
    case active
    /// It was bought in the past: the extension is locked, but it still lets people export their notes.
    case expired
    case none

    var isUnlocked: Bool { self == .trial || self == .active }
}

struct Subscription: Codable, Equatable, Sendable {
    var state: SubscriptionState
    var expires: Date?

    static let productID = "eu.notefox.yearly"
    static let missing = Subscription(state: .none, expires: nil)
}

extension Subscription {
    /// Asks StoreKit. It works offline too, because the transactions are kept on the device.
    static func fromStoreKit() async -> Subscription {
        for await entitlement in Transaction.currentEntitlements {
            guard case .verified(let transaction) = entitlement, transaction.productID == productID else { continue }
            return Subscription(unlockedBy: transaction)
        }
        if case .verified(let transaction)? = await Transaction.latest(for: productID) {
            // Right after a purchase, on the Mac, the current entitlements can still be without it
            if transaction.revocationDate == nil, let expires = transaction.expirationDate, expires > .now {
                return Subscription(unlockedBy: transaction)
            }
            return Subscription(state: .expired, expires: transaction.expirationDate)
        }
        return .missing
    }

    private init(unlockedBy transaction: Transaction) {
        self.init(state: transaction.offer?.type == .introductory ? .trial : .active, expires: transaction.expirationDate)
    }
}

/// The last state seen by the app, readable by the extension through the app group.
/// It is only a second source: the extension asks StoreKit first.
enum SharedSubscription {
    private static let key = "subscription"

    private static var defaults: UserDefaults? {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "NotefoxAppGroup") as? String, !group.isEmpty else { return nil }
        return UserDefaults(suiteName: group)
    }

    static func save(_ subscription: Subscription) {
        defaults?.set(try? JSONEncoder().encode(subscription), forKey: key)
    }

    static func load() -> Subscription? {
        guard let data = defaults?.data(forKey: key), var subscription = try? JSONDecoder().decode(Subscription.self, from: data) else { return nil }
        if subscription.state.isUnlocked, let expires = subscription.expires, expires < .now { subscription.state = .expired }
        return subscription
    }
}
