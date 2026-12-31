import StoreKit
import UIKit

/// The subscription of the App Store. The answer goes to the interface and, through the app group, to the extensions.
@MainActor
final class SubscriptionStore {
    struct Status {
        var subscription: Subscription
        var willRenew = false
        var isTrialAvailable = false
        var price: String?
        /// false: the App Store did not answer and nothing was found on this device
        var isKnown = false
    }

    enum PurchaseResult: String { case bought, cancelled, pending, failed }

    private var product: Product?
    private var updates: Task<Void, Never>?

    /// Renewals, refunds and purchases made on another device
    func listen(_ onChange: @escaping @MainActor () -> Void) {
        updates?.cancel()
        updates = Task {
            for await update in Transaction.updates {
                if case .verified(let transaction) = update { await transaction.finish() }
                onChange()
            }
        }
    }

    private func loadProduct() async -> Product? {
        if product == nil { product = try? await Product.products(for: [Subscription.productID]).first }
        return product
    }

    func status() async -> Status {
        let subscription = await Subscription.fromStoreKit()
        SharedSubscription.save(subscription)
        var status = Status(subscription: subscription)
        let product = await loadProduct()
        status.price = product?.displayPrice
        status.isKnown = product != nil || subscription.state != .none
        status.isTrialAvailable = await product?.subscription?.isEligibleForIntroOffer ?? false
        for item in (try? await product?.subscription?.status) ?? [] {
            if case .verified(let renewal) = item.renewalInfo, renewal.willAutoRenew { status.willRenew = true }
        }
        return status
    }

    func buy(in scene: UIWindowScene?) async -> PurchaseResult {
        guard let product = await loadProduct() else { return .failed }
        do {
            let result = if let scene { try await product.purchase(confirmIn: scene) } else { try await product.purchase() }
            switch result {
            case .success(.verified(let transaction)):
                await transaction.finish()
                return .bought
            case .pending: return .pending
            case .userCancelled: return .cancelled
            default: return .failed
            }
        } catch StoreKitError.userCancelled {
            return .cancelled
        } catch {
            return .failed
        }
    }

    /// Asks the password of the Apple account: only when the user presses the button
    func restore() async {
        try? await AppStore.sync()
    }

    func manage(in scene: UIWindowScene?) async {
        if let scene { try? await AppStore.showManageSubscriptions(in: scene) }
    }
}
