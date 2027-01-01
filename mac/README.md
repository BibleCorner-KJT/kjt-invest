# KJT Finance for Mac

The screens are the same files as on Android and Linux (`src/www`). The Swift files here only do what the screens ask of the Mac: keep the data file, Touch ID, files, printing, sync folder, prices.

- Needs macOS 12 or later. App ID: `today.knowingjesus.invest`.
- The version number comes from `src/www/app.js`: after changing it, run `python3 mac/make_project.py`.
- Build: open `KJTFinance.xcodeproj` in Xcode, choose "My Mac", press Run.
- Without a Mac: push a branch `mac-try...`; GitHub builds and tries the app (`.github/workflows/mac.yml`) and puts the file, **without an Apple signature**, in the branch `mac-result`.
- Tests: `tests/mac`. `SelfTest` exists only in the test build.

Your data is in `~/Library/Application Support/kjt-invest`, readable by your user only.
