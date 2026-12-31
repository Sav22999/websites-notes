import XCTest

/// The app as a person finds it: first start, a note, the note still there after closing the app, then found with a search.
/// scripts/test-ios.sh prepares the simulator with an app which was never opened, built with VITE_TEST_STORE=1: the local StoreKit
/// configuration only answers to the tests which run inside the app, so the real purchase is tried there (SubscriptionTests).
@MainActor
final class NoteTests: XCTestCase {
    private let title = "Note of the test"
    private let text = "Written on a simulator"

    func testTheNoteIsStillThereAfterClosingTheApp() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        press(app.buttons["Skip"], picture: "1 first start")
        press(app.buttons["Start the free trial"], picture: "2 subscription")
        press(app.buttons["Later"], picture: "3 account")
        press(app.buttons["New note"].firstMatch, picture: "4 no notes")
        press(app.descendants(matching: .any)["Global"].firstMatch)
        write(title, in: app.textViews["Title"])
        write(text, in: app.textViews["Text of the note"])
        press(app.buttons["Save"], picture: "5 new note")
        XCTAssertTrue(app.staticTexts["Saved"].waitForExistence(timeout: 20), "The note was not saved")
        take("6 saved note")

        app.terminate()
        app.launch()
        let note = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 60), "The note is not there anymore")
        take("7 opened again")
        theme(in: app)
        note.tap()
        let saved = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", text, text)).firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 20), "The text of the note is not there anymore")
        take("8 note opened again")
        search(in: app, for: note)
    }

    /// The cards of the themes: each one says its name and if it is the chosen one, and the app changes at once
    private func theme(in app: XCUIApplication) {
        let anything = app.descendants(matching: .any)
        let chosen = { (name: String) in anything.matching(NSPredicate(format: "label == %@ AND (selected == 1 OR value == '1')", name)).firstMatch }
        press(anything["Settings"].firstMatch)
        press(button("Theme", in: app))
        XCTAssertTrue(chosen("Same as the system").waitForExistence(timeout: 20), "The theme in use is not told")
        take("7a themes")
        press(anything["Dark"].firstMatch)
        XCTAssertTrue(chosen("Dark").waitForExistence(timeout: 20), "The new theme is not told")
        take("7b dark theme")
        press(anything["Same as the system"].firstMatch)
        if app.buttons["Back"].firstMatch.exists { app.buttons["Back"].firstMatch.tap() }
        press(anything["All notes"].firstMatch)
    }

    /// More than one term with the keyboard of the system: its Return adds a term, its Delete takes the last one away.
    /// Every term has its rule, in a sheet
    private func search(in app: XCUIApplication, for note: XCUIElement) {
        let back = app.buttons["Back"].firstMatch
        if back.exists { back.tap() }
        let field = app.searchFields["Search the notes"].firstMatch
        press(field)
        // A word which the system would like to correct
        for letter in ["t", "e", "h"] { key(letter, or: letter, in: field, of: app) }
        take("9 first term")
        key("return", or: "\n", in: field, of: app)
        XCTAssertTrue(button("teh, Can be there", in: app).waitForExistence(timeout: 20), "Return did not add the term as it was written")
        XCTAssertFalse(note.exists, "The note does not have this word")
        field.typeText("simulator\n")
        let second = button("simulator, Can be there", in: app)
        XCTAssertTrue(second.waitForExistence(timeout: 20), "Return did not add the second term")
        press(note, picture: "10 two terms")
        if back.waitForExistence(timeout: 5) { back.tap() }
        press(second)
        press(button("Must be there", in: app), picture: "11 rule of a term")
        press(app.buttons["Done"])
        XCTAssertTrue(button("simulator, Must be there", in: app).waitForExistence(timeout: 20), "The rule of the term did not change")
        XCTAssertTrue(note.waitForNonExistence(timeout: 20), "The other term is not in the note")
        press(button("teh, Can be there", in: app))
        press(button("Must not be there", in: app))
        press(app.buttons["Done"])
        XCTAssertTrue(button("without teh", in: app).waitForExistence(timeout: 20))
        XCTAssertTrue(note.waitForExistence(timeout: 20), "The note has the necessary term and not the forbidden one")
        take("12 rules")
        press(field)
        key("delete", or: XCUIKeyboardKey.delete.rawValue, in: field, of: app)
        XCTAssertTrue(button("simulator, Must be there", in: app).waitForNonExistence(timeout: 20), "Delete did not take the last term away")
        press(button("without teh", in: app))
        press(app.buttons["Remove"])
        XCTAssertTrue(button("without teh", in: app).waitForNonExistence(timeout: 20))
        XCTAssertTrue(note.waitForExistence(timeout: 20), "Without terms every note is in the list")
    }

    /// A key of the keyboard on the screen, or of the one of the Mac: a simulator can have the first one closed,
    /// or covered by an advice of the system, and then its keys exist but cannot be touched
    private func key(_ label: String, or characters: String, in field: XCUIElement, of app: XCUIApplication) {
        let key = app.keyboards.descendants(matching: .any).matching(NSPredicate(format: "label ==[c] %@", label)).firstMatch
        if app.keyboards.firstMatch.waitForExistence(timeout: 10), app.keyboards.firstMatch.frame.height > 100, key.waitForExistence(timeout: 10), key.isHittable {
            key.tap()
        } else {
            field.typeText(characters)
        }
    }

    /// By its label: a button which opens a sheet, or which stays pressed, is not among the buttons of the system
    private func button(_ label: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
    }

    /// The first start is slow on a machine with a lot to do: a minute, not a few seconds
    private func press(_ element: XCUIElement, picture: String? = nil) {
        XCTAssertTrue(element.waitForExistence(timeout: 60), "Not found: \(element)")
        if let picture { take(picture) }
        element.tap()
    }

    private func write(_ text: String, in field: XCUIElement) {
        press(field)
        field.typeText(text)
    }

    private func take(_ name: String) {
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }
}
