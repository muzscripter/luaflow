# Windows install: why it changed, signing, winget

## What happened

Windows Security (Defender) blocked `powershell -c "irm https://shiplua.com/cli/install.ps1 | iex"`
with "Access is denied" and "Threats found". The script itself is clean. Defender's behaviour
monitoring flags the **pattern**: download a script and run it in memory with `iex`
(Invoke-Expression). That is how a lot of malware loads, so it is blocked whatever the script does.

## What we do now

- **Nowhere recommends `irm | iex` any more** (site, docs, dashboard, plugin, MCP setup help, CLI
  messages). Windows install is two steps, built in one place (`windowsInstall` in
  `@luaflow/contracts`):

  ```powershell
  irm https://shiplua.com/cli/install.ps1 -OutFile $env:TEMP\shiplua-install.ps1
  powershell -ExecutionPolicy Bypass -File $env:TEMP\shiplua-install.ps1
  ```

  The first step prints nothing, which the UI says. `-ExecutionPolicy Bypass` applies to that one
  run only and changes no setting.

- `install.ps1` is plain, readable PowerShell: no `iex`/Invoke-Expression, no encoded commands, no
  hidden windows. It shows `1/4 … 4/4` progress, checks the SHA-256 of what it downloads, and ends
  with a friendly fix when Node is missing or too old or the download fails. Tests fail if any of
  those patterns come back.
- `/docs/install-help#windows-security` explains the false positive calmly and gives the safe
  steps. It never tells anyone to turn Defender off.

## One-click installer (needs a code-signing certificate)

`.github/workflows/windows-installer.yml` builds `shiplua-setup-<version>.exe` with Inno Setup
(`packaging/windows/shiplua.iss`): per-user, no admin prompt, installs into `%USERPROFILE%\.shiplua\bin`
(so `shiplua update` keeps working), adds it to PATH and checks for Node 20+ first. It runs on a
`cli-v*` tag or by hand, and uploads the installer and its SHA-256 as a workflow artifact.

It signs only when the `WINDOWS_CERT_PFX_BASE64` secret exists. Without it the file is renamed
`…-unsigned.exe`; **don't publish an unsigned installer**: SmartScreen warns on it, which is worse
than the two commands.

### What Thierry needs to buy and add

Pick one:

1. **Azure Trusted Signing** (recommended, about US$10 a month). Microsoft's own signing service; its
   signatures build SmartScreen reputation quickly. Needs an Azure subscription and identity
   validation (individual or organization; check the current eligibility rules for your country
   on Microsoft's docs). Signing then uses Microsoft's `azure/trusted-signing-action` with an Azure
   app registration instead of a PFX; tell us when the account is approved and we'll switch the
   signing step to it.
2. **An OV or EV code-signing certificate** from a CA (DigiCert, Sectigo, SSL.com, Certum, …;
   roughly US$200–600 a year). Since June 2023 these keys must live on a hardware token or cloud
   HSM, so a plain PFX export is often not possible. Cloud-HSM offers (for example SSL.com eSigner)
   come with their own GitHub Action; tell us which one you buy.
   If you do get a PFX, add two repository secrets:
   - `WINDOWS_CERT_PFX_BASE64`: the .pfx file, base64-encoded (`base64 -w0 cert.pfx`)
   - `WINDOWS_CERT_PASSWORD`: its password

Then run the workflow, download the artifact and check `signtool verify /pa` passes (the workflow
does this too).

### Publishing it

The repository is private, so the installer must be hosted where people can download it, for
example on the site at `/cli/shiplua-setup-<version>.exe`. Once a signed build is hosted we add the
download button next to the two commands.

### winget

`packaging/winget/` holds manifest templates (`ShipLua.ShipLua`, Inno, per-user, depends on
`OpenJS.NodeJS.LTS`). After a signed installer is public: fill in the version, URL and SHA-256,
check the current manifest schema, and open a PR to `microsoft/winget-pkgs`. Then
`winget install ShipLua.ShipLua` works.

Unverified until first run: the action versions (`actions/upload-artifact@v6`) and the
`choco install innosetup` step on the current `windows-latest` image.

## Microsoft false-positive submission

Submit at https://www.microsoft.com/wdsi/filesubmission (sign in with a Microsoft account;
choose **Software developer**). Suggested answers:

- **Product:** Microsoft Defender Antivirus (Windows Security)
- **Detection name:** copy it from Windows Security › Protection history on the machine that
  blocked it.
- **File:** upload the downloaded `install.ps1` (save it with
  `irm https://shiplua.com/cli/install.ps1 -OutFile shiplua-install.ps1`).
- **Should this file be:** Incorrectly detected (false positive)
- **Additional information:**

  > shiplua-install.ps1 is the installer for the shipLua CLI, a developer tool for Roblox Studio
  > (https://shiplua.com). It downloads one JavaScript file from https://shiplua.com/cli/shiplua.mjs,
  > verifies its SHA-256 against a hard-coded hash, saves it with two .cmd launchers under
  > %USERPROFILE%\.shiplua\bin and adds that folder to the user PATH. It uses no Invoke-Expression,
  > no encoded commands and no hidden windows, and needs no admin rights. The block happened when a
  > user ran it as `irm <url> | iex`; we have stopped recommending that pattern and now tell users
  > to save the script and run it with `powershell -File`. We'd appreciate a review of the
  > detection on the script and on the download-and-run command.

Keep the submission ID; Microsoft usually answers within a few days.
