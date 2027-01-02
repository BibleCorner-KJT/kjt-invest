// SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;

namespace KJTFinance {
    using Map = Dictionary<string, object>;

    /// <summary>Updates by itself. A new version is taken only when it comes from the project's own address, is newer, is complete,
    /// and carries the KJT signature (the same key as the Android app; the private part is never on GitHub).</summary>
    static class Updater {
        static readonly string[] From = { "https://raw.githubusercontent.com/BibleCorner-KJT/kjt-finance/releases/", "https://raw.githubusercontent.com/BibleCorner-KJT/kjt-invest/releases/" };   // the project's name, and the one it had before
        const string Key = "3FRkqsvY6d+6AYfwqZPWs8I9lQKGGlOTuF+Rqq48HHDLvu0wUkLkuQ7aQ/xkxGpo6RSZfEz5ApmDSC8s4TbMVDy7M2/WG2+yXOyKdk7XqCSlIqpkTvN/q62w7FMYzBrXvOezN8yQBv/J3BJJA9Ylu7Pd9rVleuUHJZo6n1uYKnx7eW1hts3Tnb+Rcbgw8mNcEexUAtzHSBZSGlxTFMy+DlBzq1SNTnVwv6OSsihRz5kAI7eakeD2h7mg8TFB0E45XwxxHGHiQ18phei0sC6VBcYSAg5FezzbUSjwzhmgkxxyui1g/dYiOkMRlatXFvB7P21QDkPpDtPwYHsbuQ2tanTQsRIv20SMfx7xbY8AiPw3I/buaueWjeA2EFwQ/BOsW+oat5HspOuRc3RH9goV4U76Q8Kox81j+sLdh7L2jW3nEOTw7x2uKwc+S3eaWYHC8sj4nZh2ak6zjCz2xxXvqew+/6QeNjHFmEWD9VkkIfzqfHefxJP1nrsYC5aQHkR3kWc7vCFaAgieZlVEadSn5BXUroTKyHguZl/qdpWjxbdE0B/VMWoIdugj3C6S4e4YC/An1NqC+SrlHIyNBAPlAeoN3sg+APNWjUesADPOm0D2T/lJjglS8dVZrYtvQx0fKXKZ0Jn0HdgoROXp68VmlZgcNlmY0fIkCJNcmQzz3u0=";
        static string Dir => Path.Combine(Store.Dir, "update");
        static string ready, readySha;
        public static bool Ready => ready != null;

        public static void Clean() { try { if (Directory.Exists(Dir)) Directory.Delete(Dir, true); } catch (Exception) { } }   // what an earlier update left behind
        static string Hex(byte[] b) => BitConverter.ToString(b).Replace("-", "").ToLowerInvariant();
        static string Sha(byte[] d) { using (var h = SHA256.Create()) return Hex(h.ComputeHash(d)); }

        /// <summary>What is signed: the system, the version and the file's fingerprint. An old file cannot pass for a new one.</summary>
        public static bool Signed(string version, string sha, string sig, string key = Key) {
            try {
                using (var r = new RSACng()) {
                    r.ImportParameters(new RSAParameters { Modulus = Convert.FromBase64String(key), Exponent = new byte[] { 1, 0, 1 } });
                    return r.VerifyData(Encoding.ASCII.GetBytes("KJT Finance windows\n" + version + "\n" + sha + "\n"), Convert.FromBase64String(sig), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
                }
            } catch (Exception) { return false; }
        }

        public static async Task<Map> Get(Map a) {
            string S(string k) => a.TryGetValue(k, out var v) ? v as string ?? "" : "";
            string url = S("url"), version = S("version"), sha = S("sha256").ToLowerInvariant(), key = Key;
            var local = "";
#if SELFTEST
            key = Environment.GetEnvironmentVariable("KJT_TEST_KEY") ?? Key; local = Environment.GetEnvironmentVariable("KJT_TEST_SETUP") ?? "";
#endif
            if (!Array.Exists(From, f => url.StartsWith(f, StringComparison.Ordinal))) throw new AppError("not from the KJT Finance project");
            if (!Version.TryParse(version, out var v1) || v1 <= Version.Parse(Program.VersionText)) throw new AppError("not a newer version");
            if (!Signed(version, sha, S("sig"), key)) throw new AppError("the signature is not right; nothing was installed");
            var d = local != "" ? File.ReadAllBytes(local) : (await Net.Fetch(url, "KJTFinance/" + Program.VersionText, 150_000_000, 600)).Body;
            if (Sha(d) != sha) throw new AppError("the downloaded file does not match; nothing was installed");
            Directory.CreateDirectory(Dir);
            var f = Path.Combine(Dir, "KJT-Finance-" + v1 + "-setup.exe");
            await Task.Run(() => Store.Write(f, d));
            ready = f; readySha = sha;
            return new Map { ["ok"] = true, ["installed"] = true };
        }

        /// <summary>After the app has saved and closed: the installer replaces it, and opens it again if you asked for that.</summary>
        public static bool Run(bool reopen) {
            if (ready == null) return false;
            try {
                using (var s = new FileStream(ready, FileMode.Open, FileAccess.Read, FileShare.Read)) {   // held open: it cannot be swapped between the check and the start
                    using (var h = SHA256.Create()) if (Hex(h.ComputeHash(s)) != readySha) return false;
                    Process.Start(new ProcessStartInfo(ready, "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CURRENTUSER" + (reopen ? " /REOPEN=1" : "")) { UseShellExecute = false })?.Dispose();
                }
                return true;
            } catch (Exception) { return false; }
        }
    }
}
