import Foundation

/// The folder shared by the app and by its extensions. The notes are not here: only the app reads and writes them.
enum AppGroup {
    static let identifier = Bundle.main.object(forInfoDictionaryKey: "NotefoxAppGroup") as? String ?? ""
    static var folder: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: identifier) }
}

/// A page or a text sent to Notefox with Share. `saved` is there when the panel has already asked everything.
struct SharedNote: Codable, Sendable {
    struct Details: Codable, Sendable {
        var kind: String
        var color: String
        var folder: String
        var tags: [String]
    }

    var id = UUID().uuidString
    var date = Date()
    var title: String
    var text: String
    var url: String
    var saved: Details?
}

/// One file for each note, so that the panel and the app can never write the same file.
enum ShareInbox {
    private static var folder: URL? { AppGroup.folder?.appendingPathComponent("Inbox", isDirectory: true) }

    static func add(_ note: SharedNote) throws {
        guard let folder else { throw CocoaError(.fileNoSuchFile) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try JSONEncoder().encode(note).write(to: folder.appendingPathComponent(note.id + ".json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    static func notes() -> [SharedNote] {
        guard let folder, let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else { return [] }
        return files
            .compactMap { try? JSONDecoder().decode(SharedNote.self, from: Data(contentsOf: $0)) }
            .sorted { $0.date < $1.date }
    }

    static func remove(_ ids: [String]) {
        guard let folder else { return }
        for id in ids where UUID(uuidString: id) != nil {
            try? FileManager.default.removeItem(at: folder.appendingPathComponent(id + ".json"))
        }
    }
}

/// What the panel of Share needs to know, written by the app: names of the labels and how many notes each address has.
struct ShareContext: Codable, Sendable {
    var folders: [String] = []
    var tags: [String] = []
    var counts: [String: Int] = [:]
    /// "it" or "en", nil for the language of the system
    var language: String?
    /// "light" or "dark", nil for the theme of the system
    var theme: String?

    private static var file: URL? { AppGroup.folder?.appendingPathComponent("share-context.json") }

    static func load() -> ShareContext {
        guard let file, let data = try? Data(contentsOf: file) else { return ShareContext() }
        return (try? JSONDecoder().decode(ShareContext.self, from: data)) ?? ShareContext()
    }

    static func save(_ json: String) throws {
        guard let file else { throw CocoaError(.fileNoSuchFile) }
        try Data(json.utf8).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}
