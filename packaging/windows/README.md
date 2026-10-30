# shipLua Windows release scaffold

The current supported installer downloads a script, then runs the saved file:

```powershell
irm https://shiplua.com/cli/install.ps1 -OutFile $env:TEMP\shiplua-install.ps1
powershell -ExecutionPolicy Bypass -File $env:TEMP\shiplua-install.ps1
```

Run each step separately. You can inspect the downloaded script before running it.

## Windows Security blocked the install

This can be a false positive. Keep Windows Security enabled. Check Protection
history for the detection name, update security definitions, and retry the official
download. If it is still blocked, stop and contact shipLua support with the detection
name. shipLua should reproduce the detection and submit the official artifact to
Microsoft for review. Do not add antivirus exclusions or bypass a detection.

## Signed installer and winget (not released)

This directory scaffolds the release process; no signed MSI or winget package is
available yet. Continue showing the two PowerShell steps until that release exists.

1. Build a per-user WiX MSI that packages the versioned CLI, both command launchers
   (`shiplua`, `shiplua-mcp`), and license notices. Require Node.js 20 or newer,
   preserve `~/.shiplua` sessions/configuration during upgrades and uninstall,
   and update the user PATH. Do not run a remote script from the MSI.
2. Obtain a trusted code-signing certificate. Keep the private key in a signing
   service or protected Windows certificate store; supply its thumbprint to
   `sign-installer.ps1`. Signing requires a release machine; this Linux task does
   not certify a Windows artifact.
3. Timestamp and verify the signature using that script. Smoke-test fresh install,
   upgrade, uninstall, a user path with spaces, and both CLI commands on Windows.
4. Publish the immutable, signed MSI over HTTPS. Hash the signed artifact, fill
   `shipLua.installer.yaml.template`, and add the version and defaultLocale
   manifests with `wingetcreate`. Verify with `winget validate` and a clean Windows
   install before submitting to microsoft/winget-pkgs.
5. Only after approval, advertise `winget install --id shipLua.shipLua --exact`.
   Retain the script routes for existing users and deployment-specific installs.
