# KJT Finance for iPhone, iPad and Mac

The screens are the same files as on Android and Linux (`src/www`). The Swift files here only do what the screens ask of the device: keep the data file, Face ID, camera, files, printing, sync folder, prices.

- Needs iOS 15 or later, or macOS 12 or later. App ID: `today.knowingjesus.invest`.
- The version number comes from `src/www/app.js`: after changing it, run `python3 ios/make_project.py`.
- Build: open `KJTFinance.xcodeproj` in Xcode, choose your team under Signing, choose your iPhone or "My Mac", press Run.
- App Store or TestFlight: Product > Archive (needs a membership of the Apple Developer Program).
- Without a Mac: push a branch `ios-try...`; GitHub builds and tries the apps (`.github/workflows/ios.yml`) and puts the files, **without an Apple signature**, in the branches `ios-result` and `mac-result`.
- Tests: `tests/ios`. `SelfTest` exists only in the test build.

Your data: on an iPhone or iPad it is in the app's private folder, encrypted by iOS while the device is locked, and left out of iCloud and computer backups: export a backup. On a Mac it is in `~/Library/Application Support/kjt-invest`, readable by your user only.
