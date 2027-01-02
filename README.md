# KJT Finance™

*by Knowing Jesus Today*

A finance app designed to encourage good money management, stewardship and a clear understanding
of your material position in this life. The verses placed around the app are there to encourage a life
better lived, in a more humane and human way. For Android, Linux (PCs and Linux phones), Mac and Windows.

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
- `src/www/` the app screens, shared by all the apps (SQLite runs inside: sql.js, MIT licence).
- `src/kjt_invest.py` the Linux app (Python, GTK 4 + WebKitGTK 6), `today.knowingjesus.Invest.yml` its Flatpak.
- `android/` the Android app (Java, no libraries); `tools/build-android.sh` builds the APK
  (the signing key is private and is never in this repository).
- `mac/` the Mac app (Swift), `windows/` the Windows app (C#); each has its own README.
- `tools/install-zip.sh` the installer used in the Linux zip.
- `.github/workflows/channel.yml` builds the Linux app (PC and ARM): signed update channel on GitHub Pages
  (when the secret FLATPAK_GPG_KEY is set) and the one-file installers in the branch `bundle`.
- Branch `releases`: `latest.json` (newest versions) and the signed Android app the Android version updates itself from.

## The real app, and copies
The real KJT Finance™ comes only from [knowingjesus.today](https://knowingjesus.today) and our official GitHub page,
[github.com/BibleCorner-KJT](https://github.com/BibleCorner-KJT) (this repository). Every Android file is signed with one
certificate. Its public SHA-256 fingerprint is

`f1d7df96b4d0c3d8cd3686a707882708e108afbe43d7038ed671914620916a42`

On Android the app checks this itself: Settings › About shows "Genuine: signed by the KJT team", or a warning.

A changed copy needs its own name and icon. See [TRADEMARK.md](TRADEMARK.md). Found a weakness? See [SECURITY.md](SECURITY.md).

## Licence
**The code is free to use. The KJT names and logos are not.**

Texts, translations, icons, music, pictures and data from others keep their own licences.

| From others | Licence |
|---|---|
| sql.js, made with Emscripten (the database engine) | MIT licence, `src/www/sql-js-LICENSE.txt` |
| SQLite, inside sql.js | public domain |
| DejaVu Serif Bold (the shape of the letters KJT in the icon) | Bitstream Vera and DejaVu font licence |
| Microsoft Edge WebView2 SDK (Windows app only) | BSD licence (3-clause); its text is installed with the app |
| Inno Setup (the Windows installer only) | Inno Setup licence |
| The Holy Bible, King James Version | public domain (in the United Kingdom, printing is reserved to the Crown) |
| St. Clement of Alexandria (Ante-Nicene Fathers) and St. John Chrysostom (translation of 1869) | public domain; St. Basil was translated from the Greek for this app |
| Exchange rates of the European Central Bank, also through Frankfurter | free to reuse when the source is named |
| Exchange rates of the Bank of Canada | free to use when the source is named |
| Exchange rates of ExchangeRate-API | free with the link "Rates By Exchange Rate API"; not to be passed on as data |
| Currency API by Fawaz Ahmed | CC0 1.0 (public domain) |
| Metal prices of gold-api.com | free to use, also commercially (its own terms) |
| Past metal prices of DataHub | ODC-PDDL 1.0 (public domain) |
| Company logos of Parqet | free with a link to parqet.com; each logo belongs to its company |
| Prices and logos of Yahoo Finance, Stooq, Umicore and Financial Modeling Prep | their own terms; they belong to their owners. They are read by the app on your device for your own use, and are not part of this project |

The code: GPL-2.0-or-later, see [LICENSE](LICENSE). The full notices: [NOTICE](NOTICE).
Copyright (C) 2026-2027 The KJT team, Knowing Jesus Today (knowingjesus.today).
