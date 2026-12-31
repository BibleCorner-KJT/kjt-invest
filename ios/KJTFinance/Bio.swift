// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
import Foundation
import LocalAuthentication
import Security

/// Face ID / Touch ID: a copy of the data key in this iPhone's keychain, released only after the owner's face or finger.
/// It never leaves the device, and iOS itself removes it when a face or finger is added or the phone's code is turned off.
enum Bio {
    private static let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "today.knowingjesus.invest", kSecAttrAccount as String: "unlock", kSecUseDataProtectionKeychain as String: true]

    static func available() -> [String: Any] {
        let c = LAContext(), ok = c.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) && allowed()
        return ["available": ok, "kind": c.biometryType == .faceID ? "Face ID" : c.biometryType == .touchID ? "Touch ID" : "Face or finger"]
    }
    /// The protected keychain needs an app signed with an Apple account: without that the choice is not offered at all.
    private static func allowed() -> Bool {
        SecItemCopyMatching(q.merging([kSecUseAuthenticationUI as String: kSecUseAuthenticationUISkip]) { $1 } as CFDictionary, nil) != errSecMissingEntitlement
    }
    static func disable() { SecItemDelete(q as CFDictionary) }

    static func enable(_ dek: String) throws {
        var err: Unmanaged<CFError>?
        guard !dek.isEmpty, let ac = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, &err) else { throw AppError("not available") }
        try ask("Turn on unlocking with your face or finger")
        disable()
        var a = q; a[kSecAttrAccessControl as String] = ac; a[kSecValueData as String] = Data(dek.utf8)
        let s = SecItemAdd(a as CFDictionary, nil)
        guard s == errSecSuccess else { throw AppError("the keychain did not accept it (\(s))") }
    }
    static func unlock() throws -> String {
        let c = LAContext(); c.localizedReason = "Open your finances"; c.localizedFallbackTitle = ""
        var a = q; a[kSecReturnData as String] = true; a[kSecUseAuthenticationContext as String] = c
        var out: CFTypeRef?
        let s = SecItemCopyMatching(a as CFDictionary, &out)
        if s == errSecItemNotFound { throw AppError("changed") }
        guard s == errSecSuccess, let d = out as? Data, let t = String(data: d, encoding: .utf8) else { throw AppError("cancelled") }
        return t
    }
    private static func ask(_ why: String) throws {
        let c = LAContext(), wait = DispatchSemaphore(value: 0); c.localizedFallbackTitle = ""
        var good = false
        c.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: why) { ok, _ in good = ok; wait.signal() }
        wait.wait()
        if !good { throw AppError("cancelled") }
    }
}
