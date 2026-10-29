; One-click Windows installer for the shipLua CLI (Inno Setup 6).
; Built and signed by .github/workflows/windows-installer.yml:
;   iscc /DAppVersion=0.1.1 /DSourceDir=..\..\apps\cli\dist shiplua.iss
; Installs for the current user only (no admin prompt) into %USERPROFILE%\.shiplua\bin, the same
; place the PowerShell installer uses, so "shiplua update" keeps working, and adds it to PATH.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\apps\cli\dist"
#endif

[Setup]
AppId={{6C1F2E7A-58B4-4E0B-9C3E-3B1A7F0D5E21}
AppName=shipLua CLI
AppVersion={#AppVersion}
AppPublisher=shipLua
AppPublisherURL=https://shiplua.com
AppSupportURL=https://shiplua.com/docs/install-help
DefaultDirName={%USERPROFILE}\.shiplua\bin
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputBaseFilename=shiplua-setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
ChangesEnvironment=yes
UninstallDisplayName=shipLua CLI
WizardStyle=modern

[Files]
Source: "{#SourceDir}\shiplua.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "shiplua.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "shiplua-mcp.cmd"; DestDir: "{app}"; Flags: ignoreversion

[Registry]
; Adds the folder to the user's PATH once.
Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; \
  ValueData: "{olddata};{app}"; Check: NeedsAddPath(ExpandConstant('{app}'))

[Code]
function NeedsAddPath(Dir: string): Boolean;
var
  Path: string;
begin
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', Path) then
  begin
    Result := True;
    exit;
  end;
  Result := Pos(';' + Uppercase(Dir) + ';', ';' + Uppercase(Path) + ';') = 0;
end;

{ shipLua runs on Node.js 20 or newer: say so plainly instead of installing something that can't start. }
function InitializeSetup(): Boolean;
var
  Code: Integer;
begin
  Result := True;
  if not Exec(ExpandConstant('{cmd}'), '/C node -e "process.exit(Number(process.versions.node.split(''.'')[0]) >= 20 ? 0 : 3)"', '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then
  begin
    MsgBox('shipLua needs Node.js 20 or newer.' #13#10#13#10 +
      'Install the LTS version from https://nodejs.org, then run this installer again.', mbInformation, MB_OK);
    Result := False;
  end;
end;
