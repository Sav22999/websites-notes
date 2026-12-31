import XCTest
@testable import Notefox

/// The app has to notice what is changed in Safari while it is open. Safari is not involved: the answers are invented.
@MainActor
final class SafariExtensionTests: XCTestCase {
    func testItNoticesThatTheExtensionIsTurnedOn() async throws {
        let safari = SafariExtension()
        var answers: [Bool?] = [nil, false, false, true]
        safari.readState = { answers.count > 1 ? answers.removeFirst() : answers[0] }

        await safari.waitUntilEnabled(checkingEvery: .milliseconds(10))
        XCTAssertEqual(safari.isEnabled, true)
        XCTAssertEqual(answers.count, 1)

        safari.readState = { false }
        await safari.waitUntilEnabled(checkingEvery: .milliseconds(10))
        XCTAssertEqual(safari.isEnabled, true, "once it is on nobody asks again, until the app comes back in front")
        await safari.refresh()
        XCTAssertEqual(safari.isEnabled, false)
    }

    func testItStopsAskingWhenTheWindowIsClosed() async throws {
        let safari = SafariExtension()
        safari.readState = { false }
        let waiting = Task { await safari.waitUntilEnabled(checkingEvery: .seconds(60)) }
        try await Task.sleep(for: .milliseconds(50))
        waiting.cancel()
        await waiting.value
        XCTAssertEqual(safari.isEnabled, false)
    }
}
