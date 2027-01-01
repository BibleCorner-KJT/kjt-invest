; SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
; SPDX-License-Identifier: GPL-2.0-or-later
; The installer: for your own user only, so it never needs an administrator, and updates install by themselves.
; iscc /DV=3.34 /DSRC=folder /DOUT=folder windows\setup.iss
[Setup]
AppId={{6F0B0C1E-3D57-4B0B-9C5E-4B4A54494E56}
AppName=KJT Finance
AppVersion={#V}
AppVerName=KJT Finance {#V}
AppPublisher=Knowing Jesus Today
AppPublisherURL=https://knowingjesus.today
AppSupportURL=https://github.com/BibleCorner-KJT/kjt-invest
VersionInfoVersion={#V}
DefaultDirName={localappdata}\Programs\KJT Finance
PrivilegesRequired=lowest
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
LicenseFile={#SRC}\LICENSE.txt
OutputDir={#OUT}
OutputBaseFilename=kjt-finance-windows-{#V}-setup
SetupIconFile=app.ico
UninstallDisplayIcon={app}\KJT Finance.exe
UninstallDisplayName=KJT Finance
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
MinVersion=10.0.17763
CloseApplications=no
RestartApplications=no
SetupLogging=yes

[Tasks]
Name: desktopicon; Description: "Put KJT Finance on the desktop"; Flags: unchecked

[InstallDelete]
Type: filesandordirs; Name: "{app}\www"

[Files]
Source: "{#SRC}\*"; DestDir: "{app}"; Excludes: "*.pdb,*.xml,Microsoft.Web.WebView2.Wpf.dll"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\KJT Finance"; Filename: "{app}\KJT Finance.exe"; AppUserModelID: "today.knowingjesus.Invest"
Name: "{autodesktop}\KJT Finance"; Filename: "{app}\KJT Finance.exe"; AppUserModelID: "today.knowingjesus.Invest"; Tasks: desktopicon

[Run]
Filename: "{app}\KJT Finance.exe"; Description: "Open KJT Finance"; Flags: postinstall nowait skipifsilent
Filename: "{app}\KJT Finance.exe"; Parameters: "--front"; Flags: nowait; Check: Reopen

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\kjt-invest\webview"
Type: filesandordirs; Name: "{localappdata}\kjt-invest\update"

[Code]
const Open = 'Local\today.knowingjesus.Invest';
function Reopen: Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:REOPEN|0}') = '1');
end;
{ the app saves your last change before it closes: the files are replaced only after that }
function Closed(Silent: Boolean; What: String): Boolean;
var I: Integer;
begin
  Result := not CheckForMutexes(Open);
  if Silent then begin
    I := 0;
    while (not Result) and (I < 150) do begin Sleep(200); I := I + 1; Result := not CheckForMutexes(Open); end;
  end else
    while not Result do begin
      if MsgBox('KJT Finance is open. Close it first, then press Retry.', mbInformation, MB_RETRYCANCEL) <> IDRETRY then Exit;
      Result := not CheckForMutexes(Open);
    end;
end;
function InitializeSetup: Boolean;
begin
  Result := Closed(WizardSilent, 'install');
end;
function InitializeUninstall: Boolean;
begin
  Result := Closed(UninstallSilent, 'remove');
end;
procedure CurUninstallStepChanged(S: TUninstallStep);
begin
  if (S = usPostUninstall) and (not UninstallSilent) then
    MsgBox('KJT Finance is removed. Your data was kept, in case you install it again. To erase it too, delete this folder:' + #13#10 + ExpandConstant('{localappdata}\kjt-invest'), mbInformation, MB_OK);
end;
