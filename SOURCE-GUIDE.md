# KJT Finance 3.32: complete source

3.31 is the repair after the audit of 27 December 2026 (tests: `tests/variants-3.31-*.js`, `tests/linux-shell-3.31.py`). Its database structure is the same as 3.30. 3.32 is the second repair (tests: `tests/variants-3.32-*.js`) and adds the phone test (`tests/android-phone`, run by GitHub for a branch named `try-…`). The notes below were written for 3.25; version numbers and checksums in them are historical.

This is the exact source of the published 3.25 release (Git commit 692e812, repository BibleCorner-KJT/kjt-invest).
Release APK SHA-256: 50dcaa64778090df093b3e1a986584d31b127b85afb9fb4658cfd03ed6382338 (the same file the repair preview was made from).

## Identity (keep unchanged)
- Android application ID: `today.knowingjesus.invest` · versionCode 3925 · versionName 3.25 (`android/AndroidManifest.xml`)
- Linux / Flatpak ID: `today.knowingjesus.Invest`
- Signing certificate: CN=Investment Tracker, SHA-256 f1d7df96b4d0c3d8cd3686a707882708e108afbe43d7038ed671914620916a42.
  Every update must be signed with this same key, or Android refuses it as an update.

## Not included, on purpose
- The Android signing key (keystore) and its password. They stay private with the owner and are never put in a repository, a ZIP or a chat. The build script takes them as arguments.
- The private Android build environment (the Android SDK installed on the build machine). The packages it needs are listed in `tools/build-android.sh`.
- No user data: no database, bank file or backup.

## Layout
- `src/www/app.js`: the whole application: calculations, ledger, double-entry journal, imports, sync, reports, user interface. Version on line 6 (`APP_VERSION`).
- `src/www/index.html`, `app.css`: the page and its styles.
- `src/www/sql-wasm.js`, `sql-wasm-b64.js`, `sql-asm.js`: SQLite (sql.js, MIT licence in `sql-js-LICENSE.txt`); the WebAssembly is embedded as base64, `sql-asm.js` is the fallback.
- `android/`: the native Android wrapper: `src/today/knowingjesus/invest/MainActivity.java` (WebView, file storage, native bridge, updates), `Bio.java` (fingerprint), `AndroidManifest.xml`, `res/`. `stubs/` are compile-time stubs for API 23.
- `src/kjt_invest.py`: the Linux wrapper (Python, GTK 3 and WebKit2GTK); `src/*.desktop`, `*.metainfo.xml`, `icons/`.
- `today.knowingjesus.Invest.yml`: the Flatpak manifest; `.github/workflows/channel.yml` builds the Flatpaks (x86_64 and aarch64) and signs the update channel with the GPG key kept only in the GitHub secret FLATPAK_GPG_KEY; `flathub/`: the Flathub submission copy.
- `tools/build-android.sh`: builds and signs the APK (`aapt2`, `d8`, `zipalign`, `apksigner`): `sh tools/build-android.sh 3.25 <keystore> <password-file>`.
- `packaging/package-linux-zip.sh`, `packaging/linux-install.sh`: make and install the Linux zip.
- `mac/`: the Mac app (see `mac/README.md`).
- `windows/`: the Windows app (see `windows/README.md`).
- `tests/`: browser test suites (Playwright; run against `src/www` served on localhost:8765) and the audit harnesses (`tests/audit-3.8/*.cjs`).
- `docs/schema-3.25.sql`: the full SQLite schema (37 tables, indexes, 91 triggers) as the app creates it.

## Database schema and migrations
There are no separate migration files: the schema and every upgrade live in `prepareDb()` in `src/www/app.js` (it starts near line 170, with the base tables at lines 110–150).
An existing database is upgraded in place each time it is opened, only with `CREATE ... IF NOT EXISTS` and `ALTER TABLE ... ADD COLUMN`; records are never recreated or deleted by an upgrade. The upgrade steps include:
- `syncMeta()`: lasting ids (uid), change times and deletion records, for sync and merge;
- `journalSync()`: the double-entry journal, rebuilt from the transactions (derived data, never the source of truth);
- `ledgerV2()` (3.21): starting balances in the middle of a history become checks plus one visible "Balance correction" entry, only when the account's balance on every day stays exactly the same (otherwise the account is left untouched);
- `locksDb()` (3.23): reconciled, sealed and archived locks as database triggers, and the bin for deleted entries;
- 3.24: `transactions.method`, `transactions.tags`, table `attachments`.
Before replacing a whole database, the app keeps a copy (`keepBeforeReplace`), and from 3.21 a safety copy of the whole database each day (last 7 days plus the first of each of the last 4 months).

## Building
- Android: `sh tools/build-android.sh <version> <keystore> <password-file>` → `dist/kjt-invest-<version>.apk`.
- Linux Flatpak: pushed to GitHub, `.github/workflows/channel.yml` builds it.
- Linux zip: `sh packaging/package-linux-zip.sh <version>`, run from a folder that has `www/`, `linux/` (the wrapper and `install.sh`) and `tools/`.

## Release status
3.25 was published to the self-update channel on 2026-12-18. As requested, no further production release is made until the financial repair has been verified.

- All browser checks: `sh tests/run-browser.sh`; random taps: `node tests/monkey-3.32.js`; the real Linux window: `python3 tests/linux-window-3.32.py <app folder> tests/android-phone/data.sqlite <picture.png>`.
- Independent calculators (nothing shared with the app's code): `node tests/property-oracle.js`, `node tests/assets-oracle.js`, `node tests/reports-oracle.js`. Two devices merging: `node tests/two-devices.js`. Run all four after any change to a calculation.
