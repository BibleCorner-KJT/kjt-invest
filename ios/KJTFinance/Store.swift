// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
import Foundation

struct AppError: LocalizedError { let text: String; init(_ t: String) { text = t }; var errorDescription: String? { text } }

/// The app's own files. They stay in the app's private folder, are encrypted by the iPhone while it is locked,
/// and are left out of iCloud and computer backups (as on Android). On a Mac only your own user can read them, and your Time Machine keeps them.
enum Store {
    #if targetEnvironment(macCatalyst)
    static let mac = true
    private static let guarded: Data.WritingOptions = [], attrs: [FileAttributeKey: Any] = [.posixPermissions: 0o700]   // a Mac protects its whole disk (FileVault)
    #else
    static let mac = false
    private static let guarded: Data.WritingOptions = .completeFileProtectionUnlessOpen, attrs: [FileAttributeKey: Any] = [.protectionKey: FileProtectionType.completeUnlessOpen]
    #endif

    static let dir: URL = {
        var d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("kjt-invest", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true, attributes: attrs)
        if mac { try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: d.path); return d }
        var v = URLResourceValues(); v.isExcludedFromBackup = true
        try? d.setResourceValues(v)
        return d
    }()
    static var db: URL { dir.appendingPathComponent("portfolio.sqlite") }
    static func exists(_ u: URL) -> Bool { FileManager.default.fileExists(atPath: u.path) }

    static func sub(_ name: String) throws -> URL {
        let d = dir.appendingPathComponent(name, isDirectory: true)
        try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true, attributes: attrs)
        return d
    }

    /// Written in full to a new file, forced to the disk, then put in place in one step: never half a file.
    static func write(_ data: Data, to u: URL) throws {
        let tmp = u.deletingLastPathComponent().appendingPathComponent(u.lastPathComponent + ".tmp")
        do {
            try data.write(to: tmp, options: guarded)
            if mac { try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: tmp.path) }
            let h = try FileHandle(forWritingTo: tmp)
            try h.synchronize()
            try h.close()
            guard rename(tmp.path, u.path) == 0 else { throw AppError("could not write \(u.lastPathComponent)") }
        } catch { try? FileManager.default.removeItem(at: tmp); throw error }
    }

    /// The database as it was when the app opened: one step back if something goes wrong.
    /// A damaged file never replaces the good copy, and no room for the copy never stops your data from opening.
    static func keepStartCopy(_ data: Data) {
        let head = data.prefix(6)
        if head == Data("SQLite".utf8) || head == Data("ITENC1".utf8) { try? write(data, to: dir.appendingPathComponent("portfolio.backup.sqlite")) }
    }

    static func list(_ d: URL, prefix: String) throws -> [[String: Any]] {
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey, .isRegularFileKey]
        return try FileManager.default.contentsOfDirectory(at: d, includingPropertiesForKeys: Array(keys)).compactMap { u in
            guard u.lastPathComponent.hasPrefix(prefix), !u.lastPathComponent.hasSuffix(".tmp"), let v = try? u.resourceValues(forKeys: keys), v.isRegularFile == true else { return nil }
            return ["name": u.lastPathComponent, "size": v.fileSize ?? 0, "mtime": Int((v.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000)]
        }
    }

    static func files(_ cmd: String, _ a: [String: Any]) throws -> [String: Any] {
        let arch = a["area"] as? String == "archive"
        let d = try sub(arch ? "sync-archive" : "kept")
        if cmd == "fileList" { return ["files": try list(d, prefix: a["prefix"] as? String ?? "")] }
        let name = a["name"] as? String ?? ""
        guard name.range(of: arch ? "\\A[A-Za-z0-9._ -]{1,160}\\z" : "\\A[A-Za-z0-9._-]{1,80}\\z", options: .regularExpression) != nil, !name.hasPrefix(".") else { throw AppError("bad file name") }
        let f = d.appendingPathComponent(name)
        switch cmd {
        case "fileRead": return exists(f) ? ["b64": try Data(contentsOf: f).base64EncodedString()] : [:]
        case "fileDelete": if exists(f) { try FileManager.default.removeItem(at: f) }; return ["ok": true]
        default: try write(try bytes(a), to: f); return ["ok": true]
        }
    }
    static func bytes(_ a: [String: Any]) throws -> Data {
        guard let s = a["b64"] as? String, let d = Data(base64Encoded: s) else { throw AppError("bad data") }
        return d
    }

    // ---------- sync between devices: only the folder you choose is touched ----------
    private static var mark: URL { dir.appendingPathComponent("sync.bookmark") }
    static func syncSet(_ folder: URL) throws {
        let ok = folder.startAccessingSecurityScopedResource(); defer { if ok { folder.stopAccessingSecurityScopedResource() } }
        try write(try folder.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil), to: mark)
    }
    static func syncFolder() -> URL? {
        guard let d = try? Data(contentsOf: mark) else { return nil }
        var stale = false
        guard let u = try? URL(resolvingBookmarkData: d, bookmarkDataIsStale: &stale) else { return nil }
        if stale { try? syncSet(u) }
        return u
    }
    static func sync(_ cmd: String, _ a: [String: Any]) throws -> [String: Any] {
        if cmd == "syncForget" { if exists(mark) { try FileManager.default.removeItem(at: mark) }; return ["ok": true] }
        let folder = syncFolder()
        if cmd == "syncInfo" { return ["set": exists(mark), "label": folder?.lastPathComponent ?? ""] }
        guard let folder else { throw AppError("no sync folder") }
        let ok = folder.startAccessingSecurityScopedResource(); defer { if ok { folder.stopAccessingSecurityScopedResource() } }
        if cmd == "syncList" {
            /* a file that is still in the cloud only: asked for, and read the next time */
            for u in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) where u.pathExtension == "icloud" { try? FileManager.default.startDownloadingUbiquitousItem(at: u) }
            return ["files": try list(folder, prefix: "").filter { !($0["name"] as! String).hasPrefix(".") }]
        }
        let name = a["name"] as? String ?? ""
        guard !name.isEmpty, !name.contains("/"), !name.hasPrefix(".") else { throw AppError("bad file name") }
        let f = folder.appendingPathComponent(name)
        switch cmd {
        case "syncRead": return exists(f) ? ["b64": try read(f).base64EncodedString()] : ["missing": true]
        case "syncWrite":
            let data = try bytes(a)
            try coordinate(f, .forReplacing) { try data.write(to: $0, options: .atomic) }
        default:   // syncDelete: never just deleted: a copy goes into the app's own archive first (the newest 30 kept)
            guard exists(f) else { break }
            let df = DateFormatter(); df.locale = Locale(identifier: "en_US_POSIX"); df.dateFormat = "yyyyMMdd-HHmmss-"
            let arch = try sub("sync-archive")
            try write(try read(f), to: arch.appendingPathComponent(df.string(from: Date()) + name))
            try coordinate(f, .forDeleting) { try FileManager.default.removeItem(at: $0) }
            let old = try FileManager.default.contentsOfDirectory(atPath: arch.path).sorted()
            for n in old.dropLast(30) { try? FileManager.default.removeItem(at: arch.appendingPathComponent(n)) }
        }
        return ["ok": true]
    }
    static func read(_ u: URL) throws -> Data {
        var out: Result<Data, Error>?, err: NSError?
        NSFileCoordinator().coordinate(readingItemAt: u, options: .withoutChanges, error: &err) { x in out = Result { try Data(contentsOf: x) } }
        if let err { throw err }
        guard let out else { throw AppError("could not read \(u.lastPathComponent)") }
        return try out.get()
    }
    private static func coordinate(_ u: URL, _ o: NSFileCoordinator.WritingOptions, _ f: (URL) throws -> Void) throws {
        var out: Result<Void, Error>?, err: NSError?
        NSFileCoordinator().coordinate(writingItemAt: u, options: o, error: &err) { x in out = Result { try f(x) } }
        if let err { throw err }
        guard let out else { throw AppError("could not write \(u.lastPathComponent)") }
        try out.get()
    }
}
