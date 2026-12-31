import Foundation
import Observation
import StoreKit

@MainActor @Observable
final class SubscriptionStore {
    /// nil until StoreKit answers for the first time
    private(set) var subscription: Subscription?
    /// nil when the App Store does not answer
    private(set) var offer: Offer?
    private(set) var isTrialAvailable = false
    private(set) var willRenew = true
    private(set) var isBusy = false
    private(set) var message: Message?

    struct Message {
        var kind: Notice.Kind
        var title: LocalizedStringResource
        var text: LocalizedStringResource
    }

    /// What the subscription costs, as the App Store says it
    struct Offer {
        /// The name of the subscription: Apple wants it next to its length and its price
        var name: String
        var price: String
        var trialDays: Int?
    }

    private var product: Product?
    private var updates: Task<Void, Never>?

    init() {}

    #if DEBUG
    /// A state without the App Store, to draw the screens in the tests
    init(subscription: Subscription, offer: Offer?, isTrialAvailable: Bool = false) {
        self.subscription = subscription
        self.offer = offer
        self.isTrialAvailable = isTrialAvailable
    }
    #endif

    func start() async {
        guard updates == nil else { return }
        // Renewals, refunds and purchases made on another device
        updates = Task { [weak self] in
            for await update in Transaction.updates {
                if case .verified(let transaction) = update { await transaction.finish() }
                await self?.refresh()
            }
        }
        await refresh()
    }

    func refresh() async {
        let current = await Subscription.fromStoreKit()
        SharedSubscription.save(current)
        subscription = current

        if product == nil { product = try? await Product.products(for: [Subscription.productID]).first }
        offer = product.map { Offer(name: $0.displayName, price: $0.displayPrice, trialDays: $0.trialDays) }
        isTrialAvailable = await product?.subscription?.isEligibleForIntroOffer ?? false
        if let status = try? await product?.subscription?.status.first, case .verified(let renewal) = status.renewalInfo {
            willRenew = renewal.willAutoRenew
        }
    }

    func subscribe() async {
        guard let product else { return }
        await run(onError: .failed) {
            switch try await product.purchase() {
            case .success(.verified(let transaction)):
                await transaction.finish()
            case .success(.unverified):
                message = .failed
            case .pending:
                message = Message(kind: .warning, title: "The purchase is waiting for approval", text: "Notefox opens as soon as it is confirmed.")
            case .userCancelled:
                break
            @unknown default:
                break
            }
        }
    }

    /// - Parameter sync: replaced in the tests, because the real one can ask for the Apple account
    func restore(sync: () async throws -> Void = { try await AppStore.sync() }) async {
        await run(onError: Message(kind: .warning, title: "The App Store does not answer", text: "Check the connection and try again.")) {
            try await sync()
            if await Subscription.fromStoreKit().state.isUnlocked == false {
                message = Message(kind: .warning, title: "No subscription to restore", text: "Check that you are using the same Apple account.")
            }
        }
    }

    private func run(onError failure: Message, _ action: () async throws -> Void) async {
        isBusy = true
        message = nil
        do {
            try await action()
        } catch StoreKitError.userCancelled {
            // nothing to say
        } catch {
            message = failure
        }
        await refresh()
        isBusy = false
    }
}

extension SubscriptionStore.Message {
    static let failed = Self(kind: .danger, title: "The purchase did not work", text: "You have not paid anything. Try again in a moment.")
}

extension Product {
    /// The length of the free trial, in days
    var trialDays: Int? {
        guard let period = subscription?.introductoryOffer?.period else { return nil }
        switch period.unit {
        case .day: return period.value
        case .week: return period.value * 7
        case .month: return period.value * 30
        default: return nil
        }
    }
}
