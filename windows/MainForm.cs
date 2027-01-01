// SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace KJTFinance {
    using Map = Dictionary<string, object>;

    /// <summary>The window: shows the app's screens (src/www, the same as on Android, Linux and Mac) and does what they ask of the computer.</summary>
    sealed class MainForm : Form {
        /* the app's own address. ".invalid" exists nowhere: only this window answers it */
        const string Home = "https://kjt-finance.invalid/";
        static readonly Color Purple = Color.FromArgb(0x3E, 0x09, 0x3F);
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill, AllowExternalDrop = false, DefaultBackgroundColor = Purple };
        readonly BlockingCollection<Action> disk = new BlockingCollection<Action>();   // one thing at a time, in the order asked
        readonly string www = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "www");
        readonly System.Windows.Forms.Timer late = new System.Windows.Forms.Timer { Interval = 8000 };
        readonly string sizeFile = Path.Combine(Store.Dir, "window.json");
        bool ready, wantsAdd, closing, closeOk, asked, secure;
        int crashes;
        public bool Reopen { get; private set; }
        public bool Ending { get; private set; }

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr w, int what, ref int v, int size);
        [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(IntPtr w, uint a);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool ShutdownBlockReasonCreate(IntPtr w, string why);
        [DllImport("user32.dll")] static extern bool ShutdownBlockReasonDestroy(IntPtr w);

        static JavaScriptSerializer Json => new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        public MainForm(bool add, bool front) {
            wantsAdd = add;
            if (front) Shown += (s, e) => { TopMost = true; Activate(); TopMost = false; };   // opened again after an update: in front, where it was
            Text = "KJT Finance"; BackColor = Purple; AutoScaleMode = AutoScaleMode.Dpi;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
            MinimumSize = new Size(380, 520); ClientSize = new Size(1100, 780); StartPosition = FormStartPosition.CenterScreen;
            RestoreSize();
            Controls.Add(web);
            new Thread(() => { foreach (var f in disk.GetConsumingEnumerable()) f(); }) { IsBackground = true, Name = "disk" }.Start();
            late.Tick += (s, e) => CloseNow();
            Load += async (s, e) => { try { await Start(); } catch (Exception x) { MessageBox.Show(this, "KJT Finance could not start: " + x.Message + "\n\nYour data was not changed.", "KJT Finance", MessageBoxButtons.OK, MessageBoxIcon.Error); closeOk = true; Close(); } };
            /* a window that is minimised counts as left: the app locks and saves as it does on a phone */
            Resize += (s, e) => { var on = WindowState != FormWindowState.Minimized; if (web.Visible != on) { web.Visible = on; if (on) web.Focus(); } };
            Activated += (s, e) => { if (ready) web.Focus(); };
        }

        async Task Start() {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Store.Dir, "webview"), new CoreWebView2EnvironmentOptions("--disable-background-networking --disable-domain-reliability") {
                IsCustomCrashReportingEnabled = true,   // = crash reports are not sent to Microsoft
                AllowSingleSignOnUsingOSPrimaryAccount = false, AreBrowserExtensionsEnabled = false });
            var o = env.CreateCoreWebView2ControllerOptions(); o.IsInPrivateModeEnabled = true;   // nothing of the screens is kept on the disk
            await web.EnsureCoreWebView2Async(env, o);
            var c = web.CoreWebView2; var s = c.Settings;
            s.AreDevToolsEnabled = false; s.AreBrowserAcceleratorKeysEnabled = false; s.IsStatusBarEnabled = false; s.IsZoomControlEnabled = false; s.IsPinchZoomEnabled = false; s.IsSwipeNavigationEnabled = false;
            s.IsGeneralAutofillEnabled = false; s.IsPasswordAutosaveEnabled = false; s.IsReputationCheckingRequired = false; s.IsBuiltInErrorPageEnabled = false; s.AreHostObjectsAllowed = false;
            c.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            c.WebResourceRequested += Serve;
            c.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith(Home, StringComparison.Ordinal)) e.Cancel = true; };
            c.FrameNavigationStarting += (_, e) => { if (!e.Uri.StartsWith(Home, StringComparison.Ordinal) && !e.Uri.StartsWith("about:", StringComparison.Ordinal)) e.Cancel = true; };
            c.NewWindowRequested += (_, e) => e.Handled = true;
            c.DownloadStarting += (_, e) => e.Cancel = true;
            c.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            c.ContextMenuRequested += RightClick;
            c.WebMessageReceived += (_, e) => { if (e.Source.StartsWith(Home, StringComparison.Ordinal)) Message(e.TryGetWebMessageAsString()); };
            c.ProcessFailed += Failed;
            c.NavigationCompleted += (_, e) => {
                if (!e.IsSuccess) return;
                ready = true; web.DefaultBackgroundColor = Color.White; QuickAdd(); web.Focus();
#if SELFTEST
                SelfTest();
#endif
            };
            await c.AddScriptToExecuteOnDocumentCreatedAsync("window.KJT_WIN=true;(()=>{const w=window.chrome.webview;window.webkit={messageHandlers:{native:{postMessage:m=>w.postMessage(m)}}};w.addEventListener('message',e=>{const m=e.data,i=m.indexOf(' ');window.__nativeReply(m.slice(0,i),m.slice(i+1));});})();");
            Jumps();
            c.Navigate(Home + "index.html");
        }

        // ---------- the page's files ----------
        static string Kind(string f) { switch (Path.GetExtension(f)) { case ".html": return "text/html; charset=utf-8"; case ".js": return "text/javascript; charset=utf-8"; case ".css": return "text/css; charset=utf-8"; case ".png": return "image/png"; case ".webp": return "image/webp"; case ".txt": return "text/plain; charset=utf-8"; default: return "application/octet-stream"; } }
        /// <summary>Gives the page its own screens and the database file. Every other address is refused: the page cannot reach the internet or your files.</summary>
        void Serve(object sender, CoreWebView2WebResourceRequestedEventArgs e) {
            var env = web.CoreWebView2.Environment; var uri = e.Request.Uri;
            if (uri.StartsWith("data:", StringComparison.Ordinal) || uri.StartsWith("blob:" + Home, StringComparison.Ordinal)) return;
            CoreWebView2WebResourceResponse No() => env.CreateWebResourceResponse(null, 404, "Not found", "");
            if (!uri.StartsWith(Home, StringComparison.Ordinal)) { e.Response = No(); return; }
            var p = new Uri(uri).AbsolutePath.TrimStart('/');
            if (p == "db") {
                var wait = e.GetDeferral();
                disk.Add(() => { byte[] d = null; try { d = Store.ReadDb(); } catch (Exception) { }
                    Ui(() => { try { e.Response = d == null ? No() : env.CreateWebResourceResponse(new MemoryStream(d), 200, "OK", "Content-Type: application/octet-stream\r\nContent-Length: " + d.Length + "\r\nCache-Control: no-store"); } finally { wait.Complete(); } }); });
                return;
            }
            try {
                if (!System.Text.RegularExpressions.Regex.IsMatch(p, @"\A[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+\z")) { e.Response = No(); return; }   // one plain file name, no folders
                var d = File.ReadAllBytes(Path.Combine(www, p));
                e.Response = env.CreateWebResourceResponse(new MemoryStream(d), 200, "OK", "Content-Type: " + Kind(p) + "\r\nContent-Length: " + d.Length + "\r\nCache-Control: no-store");
            } catch (Exception) { e.Response = No(); }
        }
        /// <summary>The right mouse button: only cut, copy, paste and the like.</summary>
        void RightClick(object sender, CoreWebView2ContextMenuRequestedEventArgs e) {
            var keep = new[] { "undo", "redo", "cut", "copy", "paste", "pasteAndMatchStyle", "selectAll" }; var m = e.MenuItems;
            for (var i = m.Count - 1; i >= 0; i--) if (!keep.Contains(m[i].Name)) m.RemoveAt(i);
            if (m.Count == 0) e.Handled = true;
        }
        void Failed(object sender, CoreWebView2ProcessFailedEventArgs e) {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited && crashes++ < 3) { ready = false; web.CoreWebView2.Navigate(Home + "index.html"); return; }   // it opens again from the saved file
            if (e.ProcessFailedKind != CoreWebView2ProcessFailedKind.RenderProcessExited && e.ProcessFailedKind != CoreWebView2ProcessFailedKind.BrowserProcessExited) return;
            ready = false; BeginInvoke(new Action(() => { MessageBox.Show(this, "The screens stopped. Your saved data is safe: start KJT Finance again.", "KJT Finance", MessageBoxButtons.OK, MessageBoxIcon.Warning); closeOk = true; Close(); }));
        }

        // ---------- what the page asks ----------
        void Ui(Action f) { try { if (IsHandleCreated && !IsDisposed) BeginInvoke(f); } catch (InvalidOperationException) { } }
        void Reply(string id, Map o) {
            string s; try { s = id + " " + Json.Serialize(o); } catch (Exception x) { s = id + " " + Json.Serialize(new Map { ["error"] = x.Message }); }
            Ui(() => { try { web.CoreWebView2?.PostWebMessageAsString(s); } catch (Exception) { } });
        }
        void Fail(string id, Exception e) => Reply(id, new Map { ["error"] = (e is AggregateException a ? a.GetBaseException() : e).Message });
        void OnDisk(string id, Func<Map> f) => disk.Add(() => { try { Reply(id, f()); } catch (Exception e) { Fail(id, e); } });
        static string Str(Map a, string k) => a.TryGetValue(k, out var v) ? v as string ?? "" : "";
        static bool On(Map a, string k) => a.TryGetValue(k, out var v) && v is bool b && b;
        static readonly Map Ok = new Map { ["ok"] = true };

        async void Message(string raw) {
#if SELFTEST
            if (raw != null && raw.StartsWith("TEST:")) { File.WriteAllText(Environment.GetEnvironmentVariable("KJT_TEST_OUT") + ".tmp", raw.Substring(5)); File.Move(Environment.GetEnvironmentVariable("KJT_TEST_OUT") + ".tmp", Environment.GetEnvironmentVariable("KJT_TEST_OUT")); return; }
#endif
            var id = "0";
            try {
                var m = Json.Deserialize<Map>(raw ?? ""); if (m == null) return;
                id = Convert.ToString(m.TryGetValue("id", out var i) ? i : "0", System.Globalization.CultureInfo.InvariantCulture);
                var a = m.TryGetValue("args", out var x) && x is Map y ? y : new Map(); var cmd = Str(m, "cmd");
                switch (cmd) {
                    case "loadDb": OnDisk(id, () => Store.Load(On(a, "url"), Home + "db")); break;
                    case "saveDb": OnDisk(id, () => Store.Save(a)); break;
                    case "fileWrite": case "fileRead": case "fileList": case "fileDelete": OnDisk(id, () => Store.Files(cmd, a)); break;
                    case "syncInfo": case "syncForget": case "syncList": case "syncRead": case "syncWrite": case "syncDelete": OnDisk(id, () => Store.Sync(cmd, a)); break;
                    case "getPrefs": OnDisk(id, Store.GetPrefs); break;
                    case "setPrefs": OnDisk(id, () => Store.SetPrefs(a)); break;
                    case "appInfo": Reply(id, new Map { ["platform"] = "windows", ["version"] = Program.VersionText }); break;
                    case "httpGet": {
                        Net.Https(Str(a, "url"));
                        try { var r = await Net.Fetch(Str(a, "url"), Str(a, "ua") == "" ? "KJTFinance/" + Program.VersionText : Str(a, "ua"), 60_000_000, 25); Reply(id, new Map { ["status"] = r.Status, ["body"] = r.Text }); }
                        catch (Exception e) { Reply(id, new Map { ["status"] = 0, ["body"] = "", ["error"] = e.GetBaseException().Message }); }
                        break; }
                    case "httpGetB64": {
                        Net.Https(Str(a, "url"));
                        try { var r = await Net.Fetch(Str(a, "url"), Str(a, "ua") == "" ? "Mozilla/5.0" : Str(a, "ua"), 300_000, 25); Reply(id, r.Status == 200 ? new Map { ["status"] = 200, ["b64"] = Convert.ToBase64String(r.Body), ["type"] = r.Type } : new Map { ["status"] = r.Status }); }
                        catch (Exception) { Reply(id, new Map { ["status"] = 0 }); }
                        break; }
                    case "copyText": if (Str(a, "text") == "") Clipboard.Clear(); else Clipboard.SetDataObject(Str(a, "text"), true, 8, 60); Reply(id, Ok); break;
                    case "openUrl": Process.Start(new ProcessStartInfo(Net.Https(Str(a, "url")).AbsoluteUri) { UseShellExecute = true })?.Dispose(); Reply(id, Ok); break;
                    case "secure": Secure(On(a, "on")); Reply(id, Ok); break;
                    case "statusBar": Bar(Str(a, "color")); Reply(id, Ok); break;
                    case "bioAvailable": Reply(id, new Map { ["available"] = false }); break;
                    case "bioDisable": Reply(id, Ok); break;
                    case "bioEnable": case "bioUnlock": throw new AppError("not available on Windows yet");
                    case "captureReceipt": throw new AppError("Could not open the camera. Use Add a photo or PDF instead.");
                    case "print": if (asked) throw new AppError("Another window is still open."); web.CoreWebView2.ShowPrintUI(CoreWebView2PrintDialogKind.Browser); Reply(id, Ok); break;   // with a preview, and "Save as PDF"
                    case "exportDb": Window(id, () => Export(id, a)); break;
                    case "importDb": Window(id, () => Import(id, a)); break;
                    case "syncPick": Window(id, () => { var f = Folder.Pick(Handle, "Choose the folder that your devices share"); if (f == null) Reply(id, new Map()); else OnDisk(id, () => { Store.SyncSet(f); return new Map { ["ok"] = true, ["label"] = Store.SyncLabel(f) }; }); }); break;
                    case "installUpdate": Reply(id, await Updater.Get(a)); break;
                    case "restartApp": if (!Updater.Ready) throw new AppError("no update is ready"); Reply(id, Ok); Reopen = true; Close(); break;
                    case "closeNow": Reply(id, Ok); if (closing) CloseNow(); break;
                    case "closeCancel": late.Stop(); closing = false; Reopen = false; Reply(id, Ok); break;   // the last save failed: the app asks you before closing
                    case "finishApp": Reply(id, Ok); break;
#if SELFTEST
                    case "testSigned": Reply(id, new Map { ["ok"] = Updater.Signed(Str(a, "version"), Str(a, "sha256"), Str(a, "sig")) }); break;
#endif
                    default: throw new AppError("unknown command");
                }
            } catch (Exception e) { Fail(id, e); }
        }

        /// <summary>One file window at a time.</summary>
        void Window(string id, Action f) {
            if (asked) throw new AppError("Another window is still open.");
            asked = true;
            Ui(() => { try { f(); } catch (Exception e) { Fail(id, e); } finally { asked = false; } });
        }
        static string Safe(string n) { foreach (var c in Path.GetInvalidFileNameChars()) n = n.Replace(c, '-'); n = n.TrimEnd('.', ' '); return n == "" || n.StartsWith(".") ? "KJT" + n : n; }
        void Export(string id, Map a) {
            var d = Store.Bytes(a); var n = Safe(Str(a, "name") == "" ? "kjt-finance.sqlite" : Str(a, "name")); var x = Path.GetExtension(n);
            using (var w = new SaveFileDialog { FileName = n, OverwritePrompt = true, AddExtension = x != "", DefaultExt = x.TrimStart('.'), RestoreDirectory = true, InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Filter = (x == "" ? "" : x.TrimStart('.').ToUpperInvariant() + " file (*" + x + ")|*" + x + "|") + "All files (*.*)|*.*" }) {
                if (w.ShowDialog(this) != DialogResult.OK) { Reply(id, new Map()); return; }
                var f = w.FileName; if (x != "" && Path.GetExtension(f) == "") f += x;
                OnDisk(id, () => { Store.Write(f, d); return new Map { ["ok"] = true, ["where"] = Path.GetFileName(f) }; });
            }
        }
        void Import(string id, Map a) {
            using (var w = new OpenFileDialog { Title = Str(a, "title") == "" ? "Choose a file" : Str(a, "title"), CheckFileExists = true, RestoreDirectory = true, Filter = Str(a, "filter") == "image" ? "Photos and PDF|*.jpg;*.jpeg;*.png;*.webp;*.gif;*.bmp;*.heic;*.pdf|All files|*.*" : "All files|*.*" }) {
                if (w.ShowDialog(this) != DialogResult.OK) { Reply(id, new Map()); return; }
                var f = w.FileName; OnDisk(id, () => new Map { ["b64"] = Convert.ToBase64String(Store.ReadPicked(f)), ["name"] = Path.GetFileName(f) });
            }
        }

        // ---------- the window ----------
        void Secure(bool on) { secure = on; if (!SetWindowDisplayAffinity(Handle, on ? 0x11u : 0u) && on) SetWindowDisplayAffinity(Handle, 1); }   // with a passcode: black in screenshots, recordings and shared screens
        void Bar(string hex) {
            try {
                var c = ColorTranslator.FromHtml(hex); int rgb = c.R | c.G << 8 | c.B << 16, dark = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 153 ? 1 : 0;
                DwmSetWindowAttribute(Handle, 20, ref dark, 4); DwmSetWindowAttribute(Handle, 35, ref rgb, 4); BackColor = c;   // the title bar in the app's colour (Windows 11)
            } catch (Exception) { }
        }
        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Bar("#3E093F"); if (secure) Secure(true); }
        void QuickAdd() { if (ready && wantsAdd) { wantsAdd = false; _ = web.CoreWebView2.ExecuteScriptAsync("window.__quickAdd && void window.__quickAdd()"); } }
        protected override void WndProc(ref Message m) {
            if (m.Msg == Program.Show && Program.Show != 0) { if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; SetForegroundWindow(Handle); Activate(); if (m.WParam == (IntPtr)1) { wantsAdd = true; QuickAdd(); } }
            else base.WndProc(ref m);
        }
        /// <summary>"New transaction" when you right-click the app in the taskbar or the Start menu, as on Android and Linux.</summary>
        static void Jumps() {
            try { var j = new System.Windows.Shell.JumpList(); j.JumpItems.Add(new System.Windows.Shell.JumpTask { Title = "New transaction", Arguments = "--add", ApplicationPath = Application.ExecutablePath, IconResourcePath = Application.ExecutablePath, CustomCategory = null }); j.Apply(); } catch (Exception) { }
        }
        void RestoreSize() {
            try {
                var a = Json.Deserialize<int[]>(File.ReadAllText(sizeFile)); var r = new Rectangle(a[0], a[1], a[2], a[3]);
                if (a[2] < 380 || a[3] < 400 || !Screen.AllScreens.Any(s => { var x = Rectangle.Intersect(s.WorkingArea, new Rectangle(r.X, r.Y, r.Width, 40)); return x.Width > 120 && x.Height > 20; })) return;
                StartPosition = FormStartPosition.Manual; Bounds = r; if (a[4] == 1) WindowState = FormWindowState.Maximized;
            } catch (Exception) { }
        }
        void KeepSize() {
            try { var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; Directory.CreateDirectory(Store.Dir); File.WriteAllText(sizeFile, Json.Serialize(new[] { r.X, r.Y, r.Width, r.Height, WindowState == FormWindowState.Maximized ? 1 : 0 })); } catch (Exception) { }
        }

        /// <summary>Closing waits until the last change is written (at most 8 seconds). The page says "closeNow".</summary>
        void AskPage() {
            closing = true;
            if (!web.Visible) web.Visible = true;
            _ = web.CoreWebView2.ExecuteScriptAsync("void (window.flushBeforeClose ? flushBeforeClose() : webkit.messageHandlers.native.postMessage(JSON.stringify({id:0,cmd:'closeNow',args:{}})))");
        }
        void CloseNow() { late.Stop(); closeOk = true; if (!nested) Close(); }
        protected override void OnFormClosing(FormClosingEventArgs e) {
            KeepSize();
            if (!closeOk && ready) {
                if (e.CloseReason == CloseReason.WindowsShutDown) {   // Windows is shutting down: it is asked to wait while the last change is written
                    Ending = true; ShutdownBlockReasonCreate(Handle, "Saving your last change");
                    try { if (!closing) AskPageNow(); var t = Stopwatch.StartNew(); while (!closeOk && closing && t.ElapsedMilliseconds < 8000) { Application.DoEvents(); Thread.Sleep(5); } } finally { ShutdownBlockReasonDestroy(Handle); }
                } else { e.Cancel = true; if (!closing) { AskPage(); late.Start(); } return; }
            }
            base.OnFormClosing(e);
        }
        void AskPageNow() { nested = true; AskPage(); }
        bool nested;
        protected override void OnFormClosed(FormClosedEventArgs e) {
            base.OnFormClosed(e);
            using (var done = new ManualResetEvent(false)) { disk.Add(() => done.Set()); disk.CompleteAdding(); done.WaitOne(8000); }   // whatever was still being written is finished
        }

#if SELFTEST
        bool tested;
        /// <summary>Only in the test build, never in the app people get: runs a test file inside the app and writes down the answer.</summary>
        void SelfTest() {
            var f = Environment.GetEnvironmentVariable("KJT_TEST"); if (tested || string.IsNullOrEmpty(f)) return; tested = true;
            var s = Environment.GetEnvironmentVariable("KJT_TEST_SYNC"); if (!string.IsNullOrEmpty(s)) Store.SyncSet(s);
            _ = web.CoreWebView2.ExecuteScriptAsync("void (async()=>{" + File.ReadAllText(f, Encoding.UTF8) + "\n})().then(r=>chrome.webview.postMessage('TEST:'+r),e=>chrome.webview.postMessage('TEST:FAIL the test itself: '+(e&&e.stack||e)))");
        }
#endif
    }

    /// <summary>Windows' own window to choose a folder.</summary>
    static class Folder {
        [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class Dialog { }
        [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFileDialog {
            [PreserveSig] int Show(IntPtr owner);
            void SetFileTypes(uint n, IntPtr t); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i); void Advise(IntPtr e, out uint c); void Unadvise(uint c);
            void SetOptions(uint o); void GetOptions(out uint o); void SetDefaultFolder(IShellItem i); void SetFolder(IShellItem i); void GetFolder(out IShellItem i); void GetCurrentSelection(out IShellItem i);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n); void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void GetResult(out IShellItem i);
        }
        [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItem { void BindToHandler(IntPtr b, ref Guid h, ref Guid r, out IntPtr v); void GetParent(out IShellItem i); void GetDisplayName(uint k, [MarshalAs(UnmanagedType.LPWStr)] out string n); void GetAttributes(uint m, out uint a); void Compare(IShellItem i, uint h, out int o); }

        public static string Pick(IntPtr owner, string title) {
            var d = (IFileDialog)new Dialog();
            try {
                d.GetOptions(out var o); d.SetOptions(o | 0x20 | 0x40 | 0x800);   // folders, only real ones on the disk
                d.SetTitle(title);
                if (d.Show(owner) != 0) return null;
                d.GetResult(out var i); i.GetDisplayName(0x80058000, out var p); return p;
            } finally { Marshal.ReleaseComObject(d); }
        }
    }
}
