import Foundation
import SQLite3

/// Notes, screenshots and settings of this device: one table of texts. Several changes are written together or not at all.
final class KeyValueDatabase: @unchecked Sendable {
    struct Failure: Error { let message: String }

    private var database: OpaquePointer?
    private let queue = DispatchQueue(label: "eu.notefox.app.database")
    /// true the first time the app is opened after it was installed
    let isNew: Bool

    init() throws {
        let folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let file = folder.appendingPathComponent("notefox.sqlite")
        isNew = !FileManager.default.fileExists(atPath: file.path)
        guard sqlite3_open_v2(file.path, &database, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nil) == SQLITE_OK else { throw failure() }
        sqlite3_busy_timeout(database, 5000)
        try run("PRAGMA journal_mode = WAL")
        try run("PRAGMA synchronous = FULL")
        try run("CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)")
    }

    deinit { sqlite3_close_v2(database) }

    func read(_ keys: [String]) throws -> [String: String] {
        try queue.sync {
            var values: [String: String] = [:]
            let statement = try prepare("SELECT value FROM entries WHERE key = ?")
            defer { sqlite3_finalize(statement) }
            for key in keys {
                bind(key, to: statement, at: 1)
                let result = sqlite3_step(statement)
                if result == SQLITE_ROW, let text = sqlite3_column_text(statement, 0) {
                    let length = Int(sqlite3_column_bytes(statement, 0))
                    values[key] = String(decoding: UnsafeBufferPointer(start: text, count: length), as: UTF8.self)
                } else if result != SQLITE_DONE && result != SQLITE_ROW {
                    throw failure()
                }
                sqlite3_reset(statement)
            }
            return values
        }
    }

    func write(set: [String: String], remove: [String]) throws {
        try queue.sync {
            try run("BEGIN IMMEDIATE")
            do {
                let insert = try prepare("INSERT INTO entries (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
                defer { sqlite3_finalize(insert) }
                for (key, value) in set {
                    bind(key, to: insert, at: 1)
                    bind(value, to: insert, at: 2)
                    guard sqlite3_step(insert) == SQLITE_DONE else { throw failure() }
                    sqlite3_reset(insert)
                }
                let delete = try prepare("DELETE FROM entries WHERE key = ?")
                defer { sqlite3_finalize(delete) }
                for key in remove {
                    bind(key, to: delete, at: 1)
                    guard sqlite3_step(delete) == SQLITE_DONE else { throw failure() }
                    sqlite3_reset(delete)
                }
                try run("COMMIT")
            } catch {
                try? run("ROLLBACK")
                throw error
            }
        }
    }

    private func bind(_ text: String, to statement: OpaquePointer?, at index: Int32) {
        // The text is copied by SQLite: the Swift string lives only during this call
        let copy = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
        var text = text
        text.withUTF8 { bytes in
            _ = bytes.withMemoryRebound(to: CChar.self) { sqlite3_bind_text(statement, index, $0.baseAddress, Int32($0.count), copy) }
        }
    }

    private func prepare(_ sql: String) throws -> OpaquePointer? {
        var statement: OpaquePointer?
        guard sqlite3_prepare_v2(database, sql, -1, &statement, nil) == SQLITE_OK else { throw failure() }
        return statement
    }

    private func run(_ sql: String) throws {
        guard sqlite3_exec(database, sql, nil, nil, nil) == SQLITE_OK else { throw failure() }
    }

    private func failure() -> Failure { Failure(message: String(cString: sqlite3_errmsg(database))) }
}
