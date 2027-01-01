// SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace KJTFinance {
    static class Program {
        public const string Id = "today.knowingjesus.Invest";
        public static readonly string VersionText = Assembly.GetExecutingAssembly().GetCustomAttribute<AssemblyInformationalVersionAttribute>().InformationalVersion;
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string id);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterWindowMessage(string name);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, int m, IntPtr a, IntPtr b);
        [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
        public static readonly int Show = RegisterWindowMessage(Id + ".show");

        [STAThread]
        static void Main(string[] args) {
            var add = Array.IndexOf(args, "--add") >= 0;
            /* one window only: two at once would write over each other's data */
            using (var one = new Mutex(false, @"Local\" + Id)) {
                var mine = false;
                try { mine = one.WaitOne(0); } catch (AbandonedMutexException) { mine = true; }
                if (!mine) { AllowSetForegroundWindow(-1); PostMessage((IntPtr)0xffff, Show, (IntPtr)(add ? 1 : 0), IntPtr.Zero); return; }
                SetCurrentProcessExplicitAppUserModelID(Id);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (!HasWebView()) { one.ReleaseMutex(); return; }
                Updater.Clean();
                var f = new MainForm(add, Array.IndexOf(args, "--front") >= 0);
                Application.Run(f);
                one.ReleaseMutex();
                if (!f.Ending) Updater.Run(f.Reopen);
            }
        }
        /// <summary>The part of Windows that draws the screens. Windows 11 has it, and nearly every Windows 10.</summary>
        static bool HasWebView() {
            try { if (!string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString())) return true; } catch (WebView2RuntimeNotFoundException) { }
            if (MessageBox.Show("KJT Finance needs Microsoft Edge WebView2, a free part of Windows that is missing on this computer.\n\nOpen Microsoft's page to install it? Then start KJT Finance again.", "KJT Finance", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                Process.Start(new ProcessStartInfo("https://go.microsoft.com/fwlink/p/?LinkId=2124703") { UseShellExecute = true });
            return false;
        }
    }
}
