# KJT Finance for Windows

The screens are the same files as on Android, Linux and Mac (`src/www`). The C# files here only do what the screens ask of the computer: keep the data file, files, printing, sync folder, prices, updates.

- Needs Windows 10 (1809) or Windows 11. It uses two parts of Windows: .NET Framework 4.8 and Microsoft Edge WebView2. No administrator is needed.
- Build on Windows with the .NET SDK: `dotnet build windows/KJTFinance.csproj -c Release -p:Version=3.34`; the installer: `iscc` with `setup.iss` (see the top of that file).
- Without Windows: push a branch `win-try...`; GitHub builds and tries the app (`.github/workflows/windows.yml`) and puts the installer in the branch `win-result`.
- Publishing: `sh tools/sign-windows.sh VERSION SETUP.EXE KEYSTORE PASSFILE` gives the signature for `latest.json`. The app installs an update only with that signature.
- Tests: `tests/windows`. The self-test exists only in the test build.

Your data is in `%LOCALAPPDATA%\kjt-invest`. Only your own Windows user can open it. Removing the app keeps it.
