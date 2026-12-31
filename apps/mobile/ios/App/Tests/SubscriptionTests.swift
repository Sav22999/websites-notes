import StoreKit
import StoreKitTest
import XCTest
@testable import Notefox

/// The states of the subscription, with the local StoreKit configuration: no App Store involved.
@MainActor
final class SubscriptionTests: XCTestCase {
    private var session: SKTestSession!
    /// "trial" or "expired", to try the app by hand in that state: see testLeaveState
    private static let stateToLeave = ProcessInfo.processInfo.environment["LEAVE_STATE"]

    override func setUp() async throws {
        session = try SKTestSession(configurationFileNamed: "Notefox")
        session.resetToDefaultState()
        session.clearTransactions()
        session.disableDialogs = true
        // StoreKit needs a moment to read the configuration
        for _ in 0..<20 where try await Product.products(for: [Subscription.productID]).isEmpty {
            try await Task.sleep(for: .milliseconds(500))
        }
    }

    override func tearDown() async throws {
        if Self.stateToLeave == nil { session.clearTransactions() }
        session.disableDialogs = false
    }

    func testTrialThenPaidThenExpired() async throws {
        let store = SubscriptionStore()
        var status = await store.status()
        XCTAssertEqual(status.subscription.state, .none)
        XCTAssertTrue(status.isKnown)
        XCTAssertTrue(status.isTrialAvailable)
        XCTAssertTrue(try XCTUnwrap(status.price).contains("0,99") || status.price!.contains("0.99"))

        let result = await store.buy(in: nil)
        XCTAssertEqual(result, .bought)
        status = await store.status()
        XCTAssertEqual(status.subscription.state, .trial)
        XCTAssertTrue(status.willRenew)
        XCTAssertFalse(status.isTrialAvailable)
        XCTAssertEqual(SharedSubscription.load()?.state, .trial)

        try session.forceRenewalOfSubscription(productIdentifier: Subscription.productID)
        status = await store.status(when: .active)
        XCTAssertEqual(status.subscription.state, .active)

        try session.expireSubscription(productIdentifier: Subscription.productID)
        status = await store.status(when: .expired)
        XCTAssertEqual(status.subscription.state, .expired)
        XCTAssertEqual(SharedSubscription.load()?.state, .expired)
    }

    /// Bought elsewhere with the same account, then "Restore purchases" in an app which was never opened
    func testRestoreFindsTheSubscriptionOfTheAccount() async throws {
        let empty = SubscriptionStore()
        await empty.restore()
        var state = await empty.status().subscription.state
        XCTAssertEqual(state, .none)

        _ = try await session.buyProduct(identifier: Subscription.productID)
        try await Task.sleep(for: .seconds(1))
        let store = SubscriptionStore()
        await store.restore()
        state = await store.status().subscription.state
        XCTAssertEqual(state, .trial)
        XCTAssertEqual(SharedSubscription.load()?.state, .trial)
    }

    func testRefundLocksTheApp() async throws {
        _ = try await session.buyProduct(identifier: Subscription.productID)
        try await Task.sleep(for: .seconds(1))
        let transaction = try XCTUnwrap(session.allTransactions().last)
        try session.refundTransaction(identifier: UInt(transaction.identifier))
        try await Task.sleep(for: .seconds(1))
        let state = await SubscriptionStore().status(when: .expired).subscription.state
        XCTAssertEqual(state, .expired)
    }

    /// Not a real test: it leaves a subscription in the simulator, so the app can be tried by hand with it.
    /// TEST_RUNNER_LEAVE_STATE=trial xcodebuild test ... -only-testing "Notefox Tests/SubscriptionTests/testLeaveState"
    func testLeaveState() async throws {
        guard let wanted = Self.stateToLeave else { throw XCTSkip("LEAVE_STATE is not set") }
        let store = SubscriptionStore()
        if wanted != "none" { _ = await store.buy(in: nil) }
        if wanted == "expired" {
            try session.expireSubscription(productIdentifier: Subscription.productID)
        }
        let state = await store.status(when: SubscriptionState(rawValue: wanted) ?? .none).subscription.state
        XCTAssertEqual(state.rawValue, wanted)
    }
}

private extension SubscriptionStore {
    /// The changes made by the test session arrive after a moment, longer when the Mac is busy: asks again for up to 20 seconds
    func status(when wanted: SubscriptionState) async -> SubscriptionStore.Status {
        var status = await status()
        for _ in 0..<40 where status.subscription.state != wanted {
            try? await Task.sleep(for: .milliseconds(500))
            status = await self.status()
        }
        return status
    }
}
