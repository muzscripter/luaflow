import { cliInstallCommands } from '@luaflow/contracts';
import { SHIPLUA_CLI_SHA256, SHIPLUA_CLI_VERSION } from './generated/shiplua-cli';

/**
 * Installers for the shipLua CLI: they download one file (Node 20 or newer runs it), check its
 * SHA-256, and add `shiplua` and `shiplua-mcp` commands under ~/.shiplua/bin.
 */

export function cliCommands(origin: string) {
  const { windows, mac } = cliInstallCommands(origin);
  return {
    /** Both Windows steps, one per line (download, then run): never `irm | iex`. */
    windows: windows.both,
    windowsSteps: windows,
    mac,
    file: `${origin}/cli/shiplua.mjs`,
  };
}

export function cliMacInstaller(origin: string): string {
  return `#!/bin/sh
# Installs the shipLua CLI (shiplua ${SHIPLUA_CLI_VERSION}) for macOS and Linux.
set -eu
if ! command -v node >/dev/null 2>&1; then
  echo 'shipLua needs Node.js 20 or newer. Install it from https://nodejs.org, then run this again.' >&2
  exit 1
fi
major=$(node -p 'process.versions.node.split(".")[0]')
if [ "$major" -lt 20 ]; then
  echo "shipLua needs Node.js 20 or newer (you have $(node --version)). Install the LTS version from https://nodejs.org, open a new terminal, then run this again." >&2
  exit 1
fi
dir="$HOME/.shiplua/bin"
mkdir -p "$dir"
curl -fsSL '${origin}/cli/shiplua.mjs' -o "$dir/shiplua.mjs.download"
sum=$( (command -v sha256sum >/dev/null 2>&1 && sha256sum "$dir/shiplua.mjs.download") || shasum -a 256 "$dir/shiplua.mjs.download")
if [ "\${sum%% *}" != '${SHIPLUA_CLI_SHA256}' ]; then
  rm -f "$dir/shiplua.mjs.download"
  echo 'The download did not match its checksum. Nothing was installed; try again.' >&2
  exit 1
fi
mv -f "$dir/shiplua.mjs.download" "$dir/shiplua.mjs"
chmod +x "$dir/shiplua.mjs"
printf '#!/bin/sh\\nexec node "$HOME/.shiplua/bin/shiplua.mjs" "$@"\\n' > "$dir/shiplua"
printf '#!/bin/sh\\nexec node "$HOME/.shiplua/bin/shiplua.mjs" mcp "$@"\\n' > "$dir/shiplua-mcp"
chmod +x "$dir/shiplua" "$dir/shiplua-mcp"
echo 'shipLua CLI ${SHIPLUA_CLI_VERSION} is installed in ~/.shiplua/bin.'
case ":$PATH:" in
  *":$dir:"*) ;;
  *) echo 'Add it to your PATH: echo '"'"'export PATH="$HOME/.shiplua/bin:$PATH"'"'"' >> ~/.zshrc (or ~/.bashrc), then open a new terminal.' ;;
esac
echo 'Next: run "shiplua bridge" and enter its code in Studio (shipLua panel > Agent), or add shiplua-mcp to your AI tool.'
`;
}

/**
 * Plain PowerShell a reader can follow, saved to a file and run with -File (see
 * `windowsInstall`): no Invoke-Expression, no encoded commands, no hidden windows, nothing that
 * looks like the tricks antivirus watches for. Problems end with a friendly fix, not a red trace.
 */
export function cliWindowsInstaller(origin: string): string {
  return `# Installs the shipLua CLI (shiplua ${SHIPLUA_CLI_VERSION}) for Windows.
# Saves shiplua.mjs and two small commands (shiplua, shiplua-mcp) in your user folder.
$ErrorActionPreference = 'Stop'
function Stop-Install([string]$message) { Write-Host ''; Write-Host $message -ForegroundColor Yellow; exit 1 }
Write-Host 'Installing the shipLua CLI ${SHIPLUA_CLI_VERSION}...'
Write-Host '  1/4 Checking for Node.js'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Stop-Install 'shipLua needs Node.js 20 or newer, and it is not installed. Get the LTS version from https://nodejs.org, open a new PowerShell window, then run the two install commands again.' }
$major = [int](node -p "process.versions.node.split('.')[0]")
if ($major -lt 20) { Stop-Install "shipLua needs Node.js 20 or newer; this computer has $(node --version). Install the LTS version from https://nodejs.org, open a new PowerShell window, then run the two install commands again." }
$dir = Join-Path $env:USERPROFILE '.shiplua\\bin'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$part = Join-Path $dir 'shiplua.mjs.download'
Write-Host '  2/4 Downloading from ${origin}'
try { Invoke-WebRequest -UseBasicParsing -Uri '${origin}/cli/shiplua.mjs' -OutFile $part } catch { Stop-Install 'The download did not finish. Check your internet connection (or proxy) and run the two install commands again.' }
Write-Host '  3/4 Checking the download'
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $part).Hash.ToLower() -ne '${SHIPLUA_CLI_SHA256}') { Remove-Item -LiteralPath $part -Force; Stop-Install 'The download did not match its checksum, so nothing was installed. Run the two install commands again; if it keeps happening, a proxy or antivirus may be changing downloads.' }
Write-Host '  4/4 Adding the shiplua command'
Move-Item -LiteralPath $part -Destination (Join-Path $dir 'shiplua.mjs') -Force
Set-Content -LiteralPath (Join-Path $dir 'shiplua.cmd') -Value '@node "%USERPROFILE%\\.shiplua\\bin\\shiplua.mjs" %*'
Set-Content -LiteralPath (Join-Path $dir 'shiplua-mcp.cmd') -Value '@node "%USERPROFILE%\\.shiplua\\bin\\shiplua.mjs" mcp %*'
$path = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not ($path -split ';' | Where-Object { $_ -eq $dir })) { [Environment]::SetEnvironmentVariable('Path', "$path;$dir", 'User'); Write-Host 'Added ~\\.shiplua\\bin to your PATH. Open a new terminal to use it.' }
Write-Host 'shipLua CLI ${SHIPLUA_CLI_VERSION} is installed.'
Write-Host 'Next: run "shiplua bridge" and enter its code in Studio (shipLua panel > Agent), or add shiplua-mcp to your AI tool.'
`;
}
