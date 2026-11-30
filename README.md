# KJT Finance (Knowing Jesus Today)

A finance app designed to encourage good money management, stewardship and a clear understanding
of your material position in this life. The verses placed around the app are there to encourage a life
better lived, in a more humane and human way. For Android and Linux (PCs and Linux phones).

Bank accounts, cards and cash with categories and imports; real estate with rent, costs and a money report;
precious metals, investments and other assets with live prices; an overview of your net worth and cash flow;
the Stewards page with Scripture and the Church Fathers; and a practice world with play money.

No accounts, no analytics, no tracking. All data stays in one SQLite database file on the device,
which can be exported and imported. An optional passcode encrypts it (AES-256-GCM), with fingerprint unlock.
The app only goes online for prices, exchange rates and its own updates.

## Screenshots
(Made with invented figures.)

<img src="screenshots/phone-1-overview.png" width="240"> <img src="screenshots/phone-2-stewards.png" width="240"> <img src="screenshots/phone-4-transactions.png" width="240">
<img src="screenshots/phone-5-categories.png" width="240"> <img src="screenshots/phone-8-property-report.png" width="240"> <img src="screenshots/phone-9-game.png" width="240">

<img src="screenshots/desktop-1-overview.png" width="720">

## Layout
- `src/www/` the app screens, shared by both apps (SQLite runs inside: sql.js, MIT licence).
- `src/kjt_invest.py` the Linux app (Python, GTK 4 + WebKitGTK 6), `today.knowingjesus.Invest.yml` its Flatpak.
- `android/` the Android app (Java, no libraries); `tools/build-android.sh` builds the APK
  (the signing key is private and is never in this repository).
- `tools/install-zip.sh` the installer used in the Linux zip.
- `.github/workflows/channel.yml` builds the Linux app (PC and ARM): signed update channel on GitHub Pages
  (when the secret FLATPAK_GPG_KEY is set) and the one-file installers in the branch `bundle`.
- Branch `releases`: `latest.json` (newest versions) and the signed Android app the Android version updates itself from.

## Licence
GPL-2.0-or-later. By Knowing Jesus Today (knowingjesus.today).
