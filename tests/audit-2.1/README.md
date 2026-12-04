# KJT Finance 2.1 accounting regression reproducer

Requires Node.js (tested with v22.16.0). No npm installation or network required. Extract the original `kjt-finance-linux-2.1.zip` separately. Run:

```sh
node harness.cjs /path/to/kjt-invest-linux/www
```

The harness loads the release's `app.js` with startup disabled and inert browser DOM callbacks, and initializes the bundled `sql-asm.js` SQLite engine. Each case uses a fresh in-memory database and invokes the actual application functions. No personal data or installed app database is used. Test outcomes appear as JSON lines with expected and actual values. This is a targeted regression reproducer, not end-to-end UI automation. A false result indicates an accounting requirement violation under the fixture's stated assumptions; some cases (e.g. card credit, closing balance) specify the intended interpretation of the input explicitly. The tests use default/unconfirmed import choices to reproduce unsafe behavior. Three control cases pass. The harness prints test results rather than exiting nonzero for failed expectations.

The Linux and Android app.js SHA-256 is `3beebf04538be697adc2f000112b237e50aa90cdbf1366bfaff941f2347e0b3e`. The Flatpak package payloads were not extracted. The fixture contains only synthetic records.
