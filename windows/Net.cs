// SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace KJTFinance {
    /// <summary>Prices, rates and updates: only https, no cookies, nothing kept.</summary>
    static class Net {
        public sealed class Answer { public int Status; public byte[] Body; public string Type = ""; public string Text => Encoding.UTF8.GetString(Body); }
        static readonly HttpClient http = new HttpClient(new HttpClientHandler { UseCookies = false, AllowAutoRedirect = false, AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate }) { Timeout = Timeout.InfiniteTimeSpan };

        public static Uri Https(string url) => Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == "https" ? u : throw new AppError("only https");

        public static async Task<Answer> Fetch(string url, string ua, long most, int seconds) {
            var u = Https(url);
            using (var stop = new CancellationTokenSource(TimeSpan.FromSeconds(seconds))) for (var hop = 0; ; hop++) {
                using (var q = new HttpRequestMessage(HttpMethod.Get, u)) {
                    q.Headers.TryAddWithoutValidation("User-Agent", ua);
                    q.Headers.TryAddWithoutValidation("Accept", "application/json, application/xml, text/xml, text/csv, */*;q=0.5");
                    using (var r = await http.SendAsync(q, HttpCompletionOption.ResponseHeadersRead, stop.Token).ConfigureAwait(false)) {
                        var s = (int)r.StatusCode;
                        if ((s == 301 || s == 302 || s == 303 || s == 307 || s == 308) && r.Headers.Location != null && hop < 6) { u = Https(new Uri(u, r.Headers.Location).AbsoluteUri); continue; }
                        using (stop.Token.Register(() => r.Dispose()))
                        using (var from = await r.Content.ReadAsStreamAsync().ConfigureAwait(false)) using (var to = new MemoryStream()) {
                            var b = new byte[81920]; int n;
                            while ((n = await from.ReadAsync(b, 0, b.Length, stop.Token).ConfigureAwait(false)) > 0) { if (to.Length + n > most) throw new AppError("the answer is too large"); to.Write(b, 0, n); }
                            var t = r.Content.Headers.ContentType;
                            return new Answer { Status = s, Body = to.ToArray(), Type = t?.MediaType ?? "" };
                        }
                    }
                }
            }
        }
    }
}
