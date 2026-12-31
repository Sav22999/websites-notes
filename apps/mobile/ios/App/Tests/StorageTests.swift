import XCTest
@testable import Notefox

final class StorageTests: XCTestCase {
    func testWritesAreAllOrNothing() throws {
        let database = try KeyValueDatabase()
        try database.write(set: ["test:a": "èmoji 🦊 e «virgolette»", "test:b": ""], remove: [])
        XCTAssertEqual(try database.read(["test:a", "test:b", "test:c"]), ["test:a": "èmoji 🦊 e «virgolette»", "test:b": ""])
        try database.write(set: ["test:a": "2"], remove: ["test:b"])
        XCTAssertEqual(try KeyValueDatabase().read(["test:a", "test:b"]), ["test:a": "2"])
        let long = String(repeating: "à\u{0}b", count: 700_000)
        try database.write(set: ["test:a": long], remove: [])
        XCTAssertEqual(try database.read(["test:a"])["test:a"], long)
        try database.write(set: [:], remove: ["test:a"])
        XCTAssertEqual(try database.read(["test:a"]), [:])
    }

    func testSecrets() throws {
        XCTAssertNil(try Keychain.get("test"))
        try Keychain.set("test", "one")
        try Keychain.set("test", "two")
        XCTAssertEqual(try Keychain.get("test"), "two")
        try Keychain.remove("test")
        try Keychain.remove("test")
        XCTAssertNil(try Keychain.get("test"))
    }

    func testShareInbox() throws {
        let note = SharedNote(title: "Title", text: "Text", url: "https://example.com/page", saved: .init(kind: "page", color: "red", folder: "", tags: ["one"]))
        try ShareInbox.add(note)
        XCTAssertEqual(ShareInbox.notes().filter { $0.id == note.id }.first?.saved?.tags, ["one"])
        ShareInbox.remove([note.id, "../share-context"])
        XCTAssertFalse(ShareInbox.notes().contains { $0.id == note.id })
    }
}
