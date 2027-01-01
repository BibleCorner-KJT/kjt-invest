// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
import PhotosUI
import UIKit
import UniformTypeIdentifiers
import WebKit

private let VERSION = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""

/// Serves the app's own screens, and the database file, to the page: kjt://app/… Nothing else can be read through it.
final class Files: NSObject, WKURLSchemeHandler {
    static let home = URL(string: "kjt://app/index.html")!
    private let www = Bundle.main.resourceURL!.appendingPathComponent("www", isDirectory: true)
    private let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "png": "image/png", "webp": "image/webp", "txt": "text/plain"]

    func webView(_ v: WKWebView, start t: WKURLSchemeTask) {
        guard let u = t.request.url else { return }
        do {
            guard u.host == "app", !u.pathComponents.contains("..") else { throw URLError(.fileDoesNotExist) }
            let db = u.path == "/db", f = db ? Store.db : www.appendingPathComponent(String(u.path.dropFirst()))
            let data = try Data(contentsOf: f)
            let h = ["Content-Type": db ? "application/octet-stream" : types[f.pathExtension] ?? "application/octet-stream", "Content-Length": "\(data.count)", "Cache-Control": "no-store"]
            t.didReceive(HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: h)!)
            t.didReceive(data)
            t.didFinish()
        } catch { t.didFailWithError(error) }
    }
    func webView(_ v: WKWebView, stop t: WKURLSchemeTask) {}
}

/// The page keeps no strong hold on the window.
private final class Weak: NSObject, WKScriptMessageHandler {
    weak var to: MainViewController?
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == "kjt" else { return }
        to?.message(m.body as? String ?? "")
    }
}

final class MainViewController: UIViewController {
    private var web: WKWebView!
    private let disk = DispatchQueue(label: "disk", qos: .userInitiated)
    private lazy var net: URLSession = {
        let c = URLSessionConfiguration.ephemeral   // no cookies and no cache are kept
        c.httpCookieAcceptPolicy = .never; c.httpShouldSetCookies = false; c.urlCache = nil; c.timeoutIntervalForRequest = 20
        return URLSession(configuration: c)
    }()
    private var ready = false, wantsAdd = false, hidesContent = false, lightBar = true
    private var shade: UIView?
    /* one window (file, photo, camera) at a time: who asked, and what to do with the answer */
    private var asked: (id: String, exporting: Bool, folder: Bool)?
    private var outgoing: URL?

    override var preferredStatusBarStyle: UIStatusBarStyle { lightBar ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Launch")
        if !Store.exists(Store.db) { Bio.disable() }   // the keychain outlives an app that was removed: an old key is not kept
        try? FileManager.default.removeItem(at: Self.outbox)
        let c = WKWebViewConfiguration(), bridge = Weak()
        bridge.to = self
        c.websiteDataStore = .nonPersistent()
        c.setURLSchemeHandler(Files(), forURLScheme: "kjt")
        c.userContentController.add(bridge, name: "native")
        c.dataDetectorTypes = []
        c.allowsInlineMediaPlayback = true
        /* the page knows it is on an iPhone or iPad; typing in a field does not zoom the page */
        let js = "window.KJT_IOS='\(Store.mac ? "mac" : "ios")';document.addEventListener('DOMContentLoaded',()=>{const m=document.querySelector('meta[name=viewport]');if(m)m.content+=', maximum-scale=1';});"
        c.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: view.bounds, configuration: c)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = .clear
        web.allowsLinkPreview = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never   // the page itself keeps clear of the notch and the home bar
        web.navigationDelegate = self
        web.uiDelegate = self
        view.addSubview(web)
        let back = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(edge))
        back.edges = .left
        view.addGestureRecognizer(back)
        web.load(URLRequest(url: Files.home))
    }

    @objc private func edge(_ g: UIScreenEdgePanGestureRecognizer) {
        if g.state == .ended, g.translation(in: view).x > 60 { run("window.__onBack && void window.__onBack()") }
    }
    private func run(_ js: String) { web.evaluateJavaScript(js, completionHandler: nil) }

    func quickAddWhenReady() { wantsAdd = true; quickAdd() }
    private func quickAdd() { if ready, wantsAdd { wantsAdd = false; run("window.__quickAdd && void window.__quickAdd()") } }

    /// With a passcode, the amounts are hidden in the list of open apps.
    func cover(_ on: Bool) {
        if !on { shade?.removeFromSuperview(); shade = nil; return }
        guard !Store.mac, hidesContent, shade == nil, let w = view.window else { return }
        let s = UIView(frame: w.bounds), i = UIImageView(image: UIImage(named: "Cover"))
        s.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        s.backgroundColor = UIColor(named: "Launch")
        i.center = CGPoint(x: s.bounds.midX, y: s.bounds.midY)
        i.autoresizingMask = [.flexibleTopMargin, .flexibleBottomMargin, .flexibleLeftMargin, .flexibleRightMargin]
        s.addSubview(i); w.addSubview(s); shade = s
    }

    /// The app was left: iOS gives a little time, and the last change is written in it.
    func saveInBackground() {
        cover(true)
        guard ready else { return }
        var task = UIBackgroundTaskIdentifier.invalid
        let end = { if task != .invalid { UIApplication.shared.endBackgroundTask(task); task = .invalid } }
        task = UIApplication.shared.beginBackgroundTask(expirationHandler: end)
        web.callAsyncJavaScript("if (typeof db !== 'undefined' && db && (saveTimer || SAVEDIRTY || SAVING)) { await saveNow(); if (SAVING) await SAVING; } return true;", arguments: [:], in: nil, in: .page) { _ in end() }
    }

    /// Mac: before the app quits or its window closes, the last change is written (at most 8 seconds).
    func saveBeforeQuit() {
        guard ready else { return }
        var done = false; let end = Date().addingTimeInterval(8)
        web.callAsyncJavaScript("if (typeof db !== 'undefined' && db && (saveTimer || SAVEDIRTY || SAVING)) { await saveNow(); if (SAVING) await SAVING; } return true;", arguments: [:], in: nil, in: .page) { _ in done = true }
        while !done, Date() < end { RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.02)) }
    }

    // ---------- what the page asks ----------
    private func reply(_ id: String, _ o: [String: Any]) {
        RunLoop.main.perform(inModes: [.common]) { [self] in
            guard let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) else { return }
            web.callAsyncJavaScript("window.__nativeReply(id, data)", arguments: ["id": id, "data": s], in: nil, in: .page, completionHandler: nil)
        }
        CFRunLoopWakeUp(CFRunLoopGetMain())
    }
    private func fail(_ id: String, _ e: Error) { reply(id, ["error": e.localizedDescription]) }
    private func onDisk(_ id: String, _ f: @escaping () throws -> [String: Any]) {
        disk.async { [self] in do { reply(id, try f()) } catch { fail(id, error) } }
    }

    fileprivate func message(_ raw: String) {
        guard let m = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any], let cmd = m["cmd"] as? String else { return }
        let id = m["id"].map { "\($0)" } ?? "0", a = m["args"] as? [String: Any] ?? [:]
        switch cmd {
        case "loadDb":
            onDisk(id) {
                guard Store.exists(Store.db) else { return [:] }
                let data = try Data(contentsOf: Store.db)
                if data.isEmpty { return [:] }
                Store.keepStartCopy(data)
                return a["url"] as? Bool == true ? ["url": "kjt://app/db", "size": data.count] : ["b64": data.base64EncodedString()]
            }
        case "saveDb": onDisk(id) { try Store.write(try Store.bytes(a), to: Store.db); return ["ok": true] }
        case "fileWrite", "fileRead", "fileList", "fileDelete": onDisk(id) { try Store.files(cmd, a) }
        case "syncInfo", "syncForget", "syncList", "syncRead", "syncWrite", "syncDelete": onDisk(id) { try Store.sync(cmd, a) }
        case "getPrefs":
            onDisk(id) { let f = Store.dir.appendingPathComponent("prefs.json"); return ["json": Store.exists(f) ? String(decoding: try Data(contentsOf: f), as: UTF8.self) : "{}"] }
        case "setPrefs": onDisk(id) { try Store.write(Data((a["json"] as? String ?? "{}").utf8), to: Store.dir.appendingPathComponent("prefs.json")); return ["ok": true] }
        case "appInfo": reply(id, ["platform": Store.mac ? "mac" : "ios", "version": VERSION])
        case "httpGet": get(id, a, "KJTFinance/" + VERSION) { r, d in ["status": r.statusCode, "body": String(decoding: d, as: UTF8.self)] }
        case "httpGetB64":
            get(id, a, "Mozilla/5.0") { r, d in
                r.statusCode == 200 && d.count <= 300_000 ? ["status": 200, "b64": d.base64EncodedString(), "type": r.value(forHTTPHeaderField: "Content-Type") ?? ""] : ["status": r.statusCode]
            }
        case "copyText": UIPasteboard.general.string = a["text"] as? String; reply(id, ["ok": true])
        case "openUrl":
            guard let u = URL(string: a["url"] as? String ?? ""), u.scheme == "https" else { return fail(id, AppError("only https")) }
            UIApplication.shared.open(u); reply(id, ["ok": true])
        case "secure": hidesContent = a["on"] as? Bool ?? false; reply(id, ["ok": true])
        case "statusBar":
            if let c = UIColor(hex: a["color"] as? String ?? "") { lightBar = c.isDark; setNeedsStatusBarAppearanceUpdate() }
            if let c = UIColor(hex: a["nav"] as? String ?? "") { view.backgroundColor = c }
            overrideUserInterfaceStyle = a["dark"] as? Bool == true ? .dark : .light   // the date wheels and lists follow the app's look
            reply(id, ["ok": true])
        case "bioAvailable": reply(id, Bio.available())
        case "bioDisable": onDisk(id) { Bio.disable(); return ["ok": true] }
        case "bioEnable": DispatchQueue.global().async { [self] in do { try Bio.enable(a["dek"] as? String ?? ""); reply(id, ["ok": true]) } catch { fail(id, error) } }
        case "bioUnlock": DispatchQueue.global().async { [self] in do { reply(id, ["dek": try Bio.unlock()]) } catch { fail(id, error) } }
        case "print": printPage(id, a["title"] as? String ?? "KJT Finance report")
        case "exportDb": exportFile(id, a)
        case "importDb": importFile(id, a)
        case "syncPick": pick(id, UIDocumentPickerViewController(forOpeningContentTypes: [.folder]), folder: true)
        case "captureReceipt": camera(id)
        case "finishApp", "closeNow", "closeCancel": reply(id, ["ok": true])   // an iPhone app does not close itself
        default: reply(id, ["error": "unknown command"])
        }
    }

    private func get(_ id: String, _ a: [String: Any], _ ua: String, _ f: @escaping (HTTPURLResponse, Data) -> [String: Any]) {
        guard let u = URL(string: a["url"] as? String ?? ""), u.scheme == "https" else { return fail(id, AppError("only https")) }
        var r = URLRequest(url: u)
        r.setValue(a["ua"] as? String ?? ua, forHTTPHeaderField: "User-Agent")
        r.setValue("application/json, application/xml, text/xml, text/csv, */*;q=0.5", forHTTPHeaderField: "Accept")
        net.dataTask(with: r) { [self] d, resp, e in
            guard let h = resp as? HTTPURLResponse, let d else { return reply(id, ["status": 0, "body": "", "error": e?.localizedDescription ?? "no answer"]) }
            reply(id, f(h, d))
        }.resume()
    }

    // ---------- windows of the phone: print, files, photos, camera ----------
    private func anchor(_ p: UIPopoverPresentationController?) {   // an iPad shows these as a small window that needs a place
        p?.sourceView = view; p?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1); p?.permittedArrowDirections = []
    }
    private func start(_ id: String, _ vc: UIViewController, exporting: Bool = false, folder: Bool = false) {
        guard asked == nil, presentedViewController == nil else { return fail(id, AppError("Another window is still open.")) }
        asked = (id, exporting, folder)
        present(vc, animated: true)
    }
    private func finish(_ o: [String: Any]) {
        guard let q = asked else { return }
        asked = nil
        if let f = outgoing { try? FileManager.default.removeItem(at: f.deletingLastPathComponent()); outgoing = nil }
        reply(q.id, o)
    }
    private func pick(_ id: String, _ p: UIDocumentPickerViewController, exporting: Bool = false, folder: Bool = false) {
        p.delegate = self
        start(id, p, exporting: exporting, folder: folder)
    }
    private static let outbox = FileManager.default.temporaryDirectory.appendingPathComponent("export", isDirectory: true)
    private func exportFile(_ id: String, _ a: [String: Any]) {
        do {
            guard asked == nil else { throw AppError("Another window is still open.") }
            let name = (a["name"] as? String ?? "kjt-finance.sqlite").replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
            let d = Self.outbox.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
            let f = d.appendingPathComponent(name.hasPrefix(".") ? "KJT" + name : name)
            try Store.bytes(a).write(to: f, options: .completeFileProtection)
            outgoing = f
            pick(id, UIDocumentPickerViewController(forExporting: [f], asCopy: true), exporting: true)
        } catch { fail(id, error) }
    }
    private func importFile(_ id: String, _ a: [String: Any]) {
        guard a["filter"] as? String == "image" else { return pick(id, UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)) }
        let s = UIAlertController(title: a["title"] as? String, message: nil, preferredStyle: .actionSheet)
        s.addAction(UIAlertAction(title: "Photos", style: .default) { [self] _ in
            var c = PHPickerConfiguration(); c.filter = .images; c.preferredAssetRepresentationMode = .compatible   // you choose one photo: the app sees no other
            let p = PHPickerViewController(configuration: c); p.delegate = self; start(id, p)
        })
        s.addAction(UIAlertAction(title: "Files (photo or PDF)", style: .default) { [self] _ in pick(id, UIDocumentPickerViewController(forOpeningContentTypes: [.image, .pdf], asCopy: true)) })
        s.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [self] _ in reply(id, [:]) })
        anchor(s.popoverPresentationController)
        guard presentedViewController == nil else { return fail(id, AppError("Another window is still open.")) }
        present(s, animated: true)
    }
    private func camera(_ id: String) {
        guard !Store.mac, UIImagePickerController.isSourceTypeAvailable(.camera) else { return fail(id, AppError("Could not open the camera. Use Add a photo or PDF instead.")) }
        let c = UIImagePickerController(); c.sourceType = .camera; c.delegate = self; c.modalPresentationStyle = .fullScreen
        start(id, c)
    }
    /// A receipt photo as JPEG, without the place where it was taken.
    private func photo(_ i: UIImage?) {
        disk.async { [self] in
            let d = i?.jpegData(compressionQuality: 0.9)
            let df = DateFormatter(); df.locale = Locale(identifier: "en_US_POSIX"); df.dateFormat = "yyyyMMdd-HHmmss"
            let o: [String: Any] = d.map { ["b64": $0.base64EncodedString(), "name": "receipt-" + df.string(from: Date()) + ".jpg"] } ?? ["error": "That photo could not be read."]
            DispatchQueue.main.async { [self] in finish(o) }
        }
    }
    private func printPage(_ id: String, _ title: String) {
        let p = UIPrintInteractionController.shared, i = UIPrintInfo(dictionary: nil)
        i.jobName = title; i.outputType = .general
        p.printInfo = i
        p.printFormatter = web.viewPrintFormatter()
        let done: UIPrintInteractionController.CompletionHandler = { [self] _, _, e in reply(id, e == nil ? ["ok": true] : ["error": e!.localizedDescription]) }
        let shown = traitCollection.userInterfaceIdiom == .pad ? p.present(from: CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1), in: view, animated: true, completionHandler: done) : p.present(animated: true, completionHandler: done)
        if !shown { fail(id, AppError("printing is not available")) }
    }
}

extension MainViewController: WKNavigationDelegate, WKUIDelegate {
    /* the window only ever shows the app's own files */
    func webView(_ v: WKWebView, decidePolicyFor n: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(n.request.url?.scheme == "kjt" && n.request.url?.host == "app" ? .allow : .cancel)
    }
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) {
        ready = true
        quickAdd()
        #if DEBUG
        SelfTest.start(v)
        #endif
    }
    /* iOS stopped the page to free memory: it opens again from the saved file */
    func webViewWebContentProcessDidTerminate(_ v: WKWebView) { ready = false; v.load(URLRequest(url: Files.home)) }
}

extension MainViewController: UIDocumentPickerDelegate, PHPickerViewControllerDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    func documentPickerWasCancelled(_ c: UIDocumentPickerViewController) { finish([:]) }
    func documentPicker(_ c: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let q = asked, let u = urls.first else { return finish([:]) }
        if q.exporting { return finish(["ok": true, "where": u.lastPathComponent]) }
        disk.async { [self] in
            var o: [String: Any]
            do {
                if q.folder { try Store.syncSet(u); o = ["ok": true, "label": u.lastPathComponent] } else {
                    let ok = u.startAccessingSecurityScopedResource(); defer { if ok { u.stopAccessingSecurityScopedResource() }; try? FileManager.default.removeItem(at: u) }   // the copy iOS made for the app
                    if (try u.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) > 200 * 1024 * 1024 { throw AppError("file too large") }
                    o = ["b64": try Data(contentsOf: u).base64EncodedString(), "name": u.lastPathComponent]
                }
            } catch { o = ["error": error.localizedDescription] }
            DispatchQueue.main.async { [self] in finish(o) }
        }
    }
    func picker(_ p: PHPickerViewController, didFinishPicking r: [PHPickerResult]) {
        p.dismiss(animated: true)
        guard let i = r.first?.itemProvider else { return finish([:]) }
        guard i.canLoadObject(ofClass: UIImage.self) else { return finish(["error": "That photo could not be read."]) }
        i.loadObject(ofClass: UIImage.self) { [self] x, _ in photo(x as? UIImage) }
    }
    func imagePickerControllerDidCancel(_ p: UIImagePickerController) { p.dismiss(animated: true); finish([:]) }
    func imagePickerController(_ p: UIImagePickerController, didFinishPickingMediaWithInfo i: [UIImagePickerController.InfoKey: Any]) {
        p.dismiss(animated: true)
        photo(i[.originalImage] as? UIImage)
    }
}

extension UIColor {
    convenience init?(hex: String) {
        var h = hex.trimmingCharacters(in: .whitespaces)
        guard h.hasPrefix("#") else { return nil }
        h.removeFirst()
        if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
        guard h.count == 6, let n = UInt32(h, radix: 16) else { return nil }
        self.init(red: CGFloat(n >> 16 & 255) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
    }
    var isDark: Bool { var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0; getRed(&r, green: &g, blue: &b, alpha: nil); return 0.299 * r + 0.587 * g + 0.114 * b < 0.6 }
}

#if DEBUG
/// Only in the test build for the simulator, never in the app people get: runs a test file inside the app and writes down the answer.
enum SelfTest {
    static func start(_ v: WKWebView) {
        let e = ProcessInfo.processInfo.environment
        guard let f = e["KJT_TEST"], let out = e["KJT_TEST_OUT"], let js = try? String(contentsOfFile: f, encoding: .utf8) else { return }
        if let s = e["KJT_TEST_SYNC"] { try? Store.syncSet(URL(fileURLWithPath: s, isDirectory: true)) }
        v.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { r in
            var t = ""
            switch r { case .success(let x): t = "\(x)"; case .failure(let e): t = "FAIL the test itself: \((e as NSError).userInfo)" }
            try? t.write(toFile: out, atomically: true, encoding: .utf8)
        }
    }
}
#endif
