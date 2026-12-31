import Foundation
import Security

/// Login id and token of the account. They stay on this device and are not in its backups.
enum Keychain {
    struct Failure: Error { let status: OSStatus }

    private static let service = "eu.notefox.app.account"

    private static func query(_ key: String?) -> [CFString: Any] {
        var query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service]
        if let key { query[kSecAttrAccount] = key }
        return query
    }

    static func get(_ key: String) throws -> String? {
        var request = query(key)
        request[kSecReturnData] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw Failure(status: status) }
        return String(decoding: data, as: UTF8.self)
    }

    static func set(_ key: String, _ value: String) throws {
        let content: [CFString: Any] = [kSecValueData: Data(value.utf8), kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        var status = SecItemUpdate(query(key) as CFDictionary, content as CFDictionary)
        if status == errSecItemNotFound { status = SecItemAdd(query(key).merging(content) { $1 } as CFDictionary, nil) }
        guard status == errSecSuccess else { throw Failure(status: status) }
    }

    /// Without a key: everything. The Keychain survives when the app is removed, the notes do not
    static func remove(_ key: String? = nil) throws {
        let status = SecItemDelete(query(key) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure(status: status) }
    }
}
