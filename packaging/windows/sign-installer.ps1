# Release scaffold: use a code-signing certificate in the Windows certificate store.
# Run on a release machine with PowerShell and signtool.exe; no private keys in the repo.
param(
    [Parameter(Mandatory = $true)][string]$Installer,
    [Parameter(Mandatory = $true)][string]$CertificateThumbprint
)
$ErrorActionPreference = 'Stop'
if ([IO.Path]::GetExtension($Installer) -notin '.msi', '.exe') {
    throw 'Supply the built shipLua MSI or EXE installer.'
}
if (-not (Test-Path -LiteralPath $Installer -PathType Leaf)) { throw 'Installer not found.' }
if (-not (Get-Command signtool.exe -ErrorAction SilentlyContinue)) { throw 'Install the Windows SDK signing tools.' }
& signtool.exe sign /sha1 $CertificateThumbprint /fd SHA256 /tr https://timestamp.digicert.com /td SHA256 $Installer
if ($LASTEXITCODE -ne 0) { throw 'Installer signing failed.' }
& signtool.exe verify /pa /all $Installer
if ($LASTEXITCODE -ne 0) { throw 'Installer signature verification failed.' }
Get-FileHash -Algorithm SHA256 -LiteralPath $Installer
