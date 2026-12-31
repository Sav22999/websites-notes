import StoreKit
import StoreKitTest
import XCTest
@testable import Notefox

struct LocalStoreIsNotReady: Error {}

/// The local StoreKit configuration: no App Store involved.
/// It stays in the simulator after the tests, without any purchase: the app can then be used by hand.
@MainActor
class SubscriptionTestCase: XCTestCase {
    private(set) var session: SKTestSession!

    /// "trial" or "expired", to try the extension by hand in that state: see testLeaveState
    static let stateToLeave = ProcessInfo.processInfo.environment["LEAVE_STATE"]

    override func setUp() async throws {
        session = try SKTestSession(configurationFileNamed: "Notefox")
        session.resetToDefaultState()
        session.clearTransactions()
        session.disableDialogs = true
        // StoreKit needs a moment to read the configuration, more on a simulator that has just started.
        // Without it the tests would talk to the real App Store: better to stop here.
        for _ in 0..<60 {
            if try await !Product.products(for: [Subscription.productID]).isEmpty { return }
            try await Task.sleep(for: .milliseconds(500))
        }
        throw LocalStoreIsNotReady()
    }

    override func tearDown() async throws {
        if Self.stateToLeave == nil { session.clearTransactions() }
        session.disableDialogs = false
    }
}

/// The states of the subscription
final class SubscriptionTests: SubscriptionTestCase {
    private func yearly() async throws -> Product {
        let products = try await Product.products(for: [Subscription.productID])
        return try XCTUnwrap(products.first)
    }

    /// StoreKit takes a moment to know what the test has changed: on the Mac a forced expiry takes about 15 seconds
    private func wait(for state: SubscriptionState, in store: SubscriptionStore) async throws {
        for _ in 0..<60 {
            try await Task.sleep(for: .milliseconds(500))
            await store.refresh()
            if store.subscription?.state == state { return }
        }
        XCTFail("the state is still \(String(describing: store.subscription?.state)) and not \(state)")
    }

    func test1_nothingBought() async throws {
        let state = await Subscription.fromStoreKit().state
        XCTAssertEqual(state, .none)
        let product = try await yearly()
        XCTAssertEqual(product.price, 0.99)
        XCTAssertEqual(product.trialDays, 7)
        let isEligible = await product.subscription?.isEligibleForIntroOffer
        XCTAssertEqual(isEligible, true)
    }

    func test2_trialThenPaidThenExpired() async throws {
        let store = SubscriptionStore()
        await store.refresh()
        XCTAssertTrue(store.isTrialAvailable)

        await store.subscribe()
        XCTAssertNil(store.message)
        XCTAssertEqual(store.subscription?.state, .trial)

        try session.forceRenewalOfSubscription(productIdentifier: Subscription.productID)
        try await wait(for: .active, in: store)
        XCTAssertFalse(store.isTrialAvailable)

        try session.expireSubscription(productIdentifier: Subscription.productID)
        try await wait(for: .expired, in: store)
        XCTAssertFalse(store.isTrialAvailable)
    }

    func test3_restoreAndCancel() async throws {
        let store = SubscriptionStore()
        await store.restore(sync: {})
        XCTAssertNotNil(store.message, "without a purchase there is nothing to restore")
        XCTAssertEqual(store.subscription?.state, SubscriptionState.none)

        // bought on another device: this store does not know it yet
        let transaction = try await session.buyProduct(identifier: Subscription.productID)
        try await Task.sleep(for: .seconds(1))
        await store.restore(sync: {})
        XCTAssertNil(store.message)
        XCTAssertEqual(store.subscription?.state, .trial)
        XCTAssertTrue(store.willRenew)

        // cancelled: it works until its end
        try session.disableAutoRenewForTransaction(identifier: UInt(transaction.id))
        try await Task.sleep(for: .seconds(1))
        await store.refresh()
        XCTAssertEqual(store.subscription?.state, .trial)
        XCTAssertFalse(store.willRenew)
    }

    func test4_refundLocksTheExtension() async throws {
        _ = try await session.buyProduct(identifier: Subscription.productID)
        try await Task.sleep(for: .seconds(1))
        var state = await Subscription.fromStoreKit().state
        XCTAssertTrue(state.isUnlocked)

        let transaction = try XCTUnwrap(session.allTransactions().last)
        try session.refundTransaction(identifier: UInt(transaction.identifier))
        try await Task.sleep(for: .seconds(1))
        state = await Subscription.fromStoreKit().state
        XCTAssertEqual(state, .expired)
    }

    /// Not a real test: it leaves a subscription in the simulator, so the extension can be tried by hand with it.
    /// TEST_RUNNER_LEAVE_STATE=expired xcodebuild test ... -only-testing "Notefox Tests/SubscriptionTests/testLeaveState"
    func testLeaveState() async throws {
        guard let wanted = Self.stateToLeave.flatMap(SubscriptionState.init) else { throw XCTSkip("LEAVE_STATE is not set") }
        let store = SubscriptionStore()
        await store.refresh()
        await store.subscribe()
        if wanted == .expired {
            try session.expireSubscription(productIdentifier: Subscription.productID)
            try await Task.sleep(for: .seconds(1))
            await store.refresh()
        }
        XCTAssertEqual(store.subscription?.state, wanted)
    }
}
