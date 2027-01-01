// SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace KJTFinance {
    using Map = Dictionary<string, object>;

    /// <summary>What went wrong, in words for the person.</summary>
    sealed class AppError : Exception { public AppError(string t) : base(t) { } }

    /// <summary>The app's own files, in %LOCALAPPDATA%\kjt-invest: only your own Windows user can open them, and they are never copied to a server.</summary>
    static class Store {
        public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolderOption.Create), "kjt-invest");
        public static string Db => Path.Combine(Dir, "portfolio.sqlite");
        static string Prefs => Path.Combine(Dir, "prefs.json");
        static string Mark => Path.Combine(Dir, "sync-folder.txt");
        static readonly Map Ok = new Map { ["ok"] = true };

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool MoveFileEx(string from, string to, int flags);

        static string Sub(string name) { var d = Path.Combine(Dir, name); Directory.CreateDirectory(d); return d; }
        static bool There(string p) => File.Exists(p) || Directory.Exists(p);

        /// <summary>A virus scanner or a sync program can hold a file for a moment: tried again for about 2 seconds.</summary>
        static T Again<T>(Func<T> f) {
            for (var i = 0; ; i++) {
                try { return f(); }
                catch (IOException e) when (i < 10 && !(e is FileNotFoundException) && !(e is DirectoryNotFoundException)) { Thread.Sleep(40 * (i + 1)); }
            }
        }
        static byte[] Read(string p) => Again(() => {
            using (var s = new FileStream(p, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) {
                var b = new byte[s.Length]; var n = 0;
                while (n < b.Length) { var k = s.Read(b, n, b.Length - n); if (k == 0) throw new IOException("the file changed while it was read"); n += k; }
                return b;
            }
        });

        /// <summary>Written in full to a new file, forced to the disk, then put in place in one step: never half a file.</summary>
        public static void Write(string p, byte[] data) {
            var tmp = Path.Combine(Path.GetDirectoryName(p), "." + Path.GetFileName(p) + ".tmp");
            try {
                Again(() => { using (var s = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None)) { s.Write(data, 0, data.Length); s.Flush(true); } return 0; });
                Again(() => { if (!MoveFileEx(tmp, p, 1 | 8)) throw new IOException("could not write " + Path.GetFileName(p) + " (" + new Win32Exception(Marshal.GetLastWin32Error()).Message + ")"); return 0; });   // replace, and only return when it is on the disk
            } catch { try { File.Delete(tmp); } catch (Exception) { } throw; }
        }
        public static byte[] Bytes(Map a) {
            try { return Convert.FromBase64String(a["b64"] as string); } catch (Exception) { throw new AppError("bad data"); }
        }
        static string Str(Map a, string k) => a.TryGetValue(k, out var v) ? v as string ?? "" : "";

        public static byte[] ReadDb() => Read(Db);
        public static Map Load(bool asUrl, string url) {
            Directory.CreateDirectory(Dir);
            if (!There(Db)) return new Map();
            var d = Read(Db);   // a file that cannot be read is an error: it is never taken for an empty one
            if (d.Length == 0) return new Map();
            /* The database as it was when the app opened: one step back if something goes wrong.
               A damaged file never replaces the good copy, and no room for the copy never stops your data from opening. */
            var h = Encoding.ASCII.GetString(d, 0, Math.Min(6, d.Length));
            if (h == "SQLite" || h == "ITENC1") try { Write(Path.Combine(Dir, "portfolio.backup.sqlite"), d); } catch (Exception) { }
            return asUrl ? new Map { ["url"] = url, ["size"] = d.Length } : new Map { ["b64"] = Convert.ToBase64String(d) };
        }
        public static Map Save(Map a) { var d = Bytes(a); Directory.CreateDirectory(Dir); Write(Db, d); return Ok; }
        public static Map GetPrefs() => new Map { ["json"] = There(Prefs) ? Encoding.UTF8.GetString(Read(Prefs)) : "{}" };
        public static Map SetPrefs(Map a) { Directory.CreateDirectory(Dir); Write(Prefs, Encoding.UTF8.GetBytes(Str(a, "json") == "" ? "{}" : Str(a, "json"))); return Ok; }

        static List<Map> List(string d, string prefix) => new DirectoryInfo(d).GetFiles().Where(f => f.Name.StartsWith(prefix, StringComparison.Ordinal) && !f.Name.StartsWith(".") && !f.Name.EndsWith(".tmp"))
            .Select(f => new Map { ["name"] = f.Name, ["size"] = f.Length, ["mtime"] = new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds() }).ToList();

        /* names that Windows reads as something else: CON, a trailing dot or space, a: */
        static readonly Regex Odd = new Regex(@"^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$|[. ]$|[\x00-\x1f<>:""/\\|?*]", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        public static Map Files(string cmd, Map a) {
            var arch = Str(a, "area") == "archive"; var d = Sub(arch ? "sync-archive" : "kept");
            if (cmd == "fileList") return new Map { ["files"] = List(d, Str(a, "prefix")) };
            var n = Str(a, "name");
            if (!Regex.IsMatch(n, arch ? @"\A[A-Za-z0-9._ -]{1,160}\z" : @"\A[A-Za-z0-9._-]{1,80}\z") || n.StartsWith(".") || Odd.IsMatch(n)) throw new AppError("bad file name");
            var f = Path.Combine(d, n);
            if (cmd == "fileRead") return There(f) ? new Map { ["b64"] = Convert.ToBase64String(Read(f)) } : new Map();
            if (cmd == "fileDelete") { Again(() => { File.Delete(f); return 0; }); return Ok; }
            Write(f, Bytes(a)); return Ok;
        }

        // ---------- sync between devices: only the folder you choose is touched ----------
        public static void SyncSet(string folder) { Directory.CreateDirectory(Dir); Write(Mark, Encoding.UTF8.GetBytes(folder)); }
        public static string SyncLabel(string f) => new DirectoryInfo(f).Name;
        public static Map Sync(string cmd, Map a) {
            if (cmd == "syncForget") { File.Delete(Mark); return Ok; }
            var folder = File.Exists(Mark) ? Encoding.UTF8.GetString(Read(Mark)) : "";
            if (cmd == "syncInfo") return new Map { ["set"] = folder != "", ["label"] = folder == "" ? "" : SyncLabel(folder) };
            if (folder == "") throw new AppError("no sync folder");
            if (!Directory.Exists(folder)) throw new AppError("The sync folder cannot be found: " + folder);
            if (cmd == "syncList") return new Map { ["files"] = List(folder, "") };
            var n = Str(a, "name");
            if (n == "" || n.StartsWith(".") || Odd.IsMatch(n)) throw new AppError("bad file name");
            var f = Path.Combine(folder, n);
            if (cmd == "syncRead") return There(f) ? new Map { ["b64"] = Convert.ToBase64String(Read(f)) } : new Map { ["missing"] = true };
            if (cmd == "syncWrite") { Write(f, Bytes(a)); return Ok; }
            /* syncDelete: never just deleted: a copy goes into the app's own archive first (the newest 30 kept) */
            if (!File.Exists(f)) return Ok;
            var arch = Sub("sync-archive");
            Write(Path.Combine(arch, DateTime.Now.ToString("yyyyMMdd-HHmmss-", System.Globalization.CultureInfo.InvariantCulture) + n), Read(f));
            Again(() => { File.Delete(f); return 0; });
            foreach (var old in Directory.GetFiles(arch).OrderByDescending(x => Path.GetFileName(x), StringComparer.Ordinal).Skip(30)) try { File.Delete(old); } catch (Exception) { }
            return Ok;
        }
        public static byte[] ReadPicked(string p) {
            if (new FileInfo(p).Length > 200L * 1024 * 1024) throw new AppError("file too large");
            return Read(p);
        }
    }
}
