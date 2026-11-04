import { SHIPLUA_CLI_SHA256, SHIPLUA_CLI_VERSION } from './generated/shiplua-cli';

/**
 * Installers for the shipLua CLI: they download one file (Node 20 or newer runs it), check its
 * SHA-256, and add `shiplua` and `shiplua-mcp` commands under ~/.shiplua/bin.
 */

export function cliCommands(origin: string) {
  return {
    windows: `irm ${origin}/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1\npowershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1`,
    mac: `curl -fsSL ${origin}/cli/install.sh | sh`,
    file: `${origin}/cli/shiplua.mjs`,
  };
}

export function cliMacInstaller(origin: string): string {
  return `#!/bin/sh
# Installs the shipLua CLI (shiplua ${SHIPLUA_CLI_VERSION}) for macOS and Linux.
set -eu
if ! command -v node >/dev/null 2>&1; then
  echo 'shipLua needs Node.js 20 or newer, and this computer has no Node.js yet.' >&2
  echo 'Install the LTS version from https://nodejs.org (on a Mac with Homebrew: brew install node),' >&2
  echo 'open a new terminal, check it with: node --version, then run this again.' >&2
  exit 1
fi
major=$(node -p 'process.versions.node.split(".")[0]')
if [ "$major" -lt 20 ]; then
  echo "shipLua needs Node.js 20 or newer (you have $(node --version))." >&2
  echo 'Install the LTS version from https://nodejs.org, open a new terminal, then run this again.' >&2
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
  *":$dir:"*) echo 'Next: run shiplua. The first time it gives you a link to sign in.' ;;
  *)
    case "$(basename "\${SHELL:-sh}")" in
      zsh) rc='~/.zshrc' ;;
      bash) if [ "$(uname)" = Darwin ]; then rc='~/.bash_profile'; else rc='~/.bashrc'; fi ;;
      fish) rc='' ;;
      *) rc='~/.profile' ;;
    esac
    echo 'Add it to your PATH, then open a new terminal:'
    if [ -z "$rc" ]; then
      echo '  fish_add_path ~/.shiplua/bin'
    else
      echo '  echo '"'"'export PATH="$HOME/.shiplua/bin:$PATH"'"'"' >> '"$rc"
    fi
    echo 'Next: run shiplua. The first time it gives you a link to sign in.' ;;
esac
`;
}

export function cliWindowsInstaller(origin: string): string {
  return `# Installs the shipLua CLI (shiplua ${SHIPLUA_CLI_VERSION}) for Windows.
$ErrorActionPreference = 'Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'shipLua needs Node.js 20 or newer, and this computer has no Node.js yet. Install it with:'
  Write-Host '  winget install OpenJS.NodeJS.LTS'
  Write-Host '(or the LTS installer from https://nodejs.org). Then open a new PowerShell window, check it with: node --version, and run this again.'
  exit 1
}
$major = [int](node -p "process.versions.node.split('.')[0]")
if ($major -lt 20) {
  Write-Host "shipLua needs Node.js 20 or newer (you have $(node --version)). Update it with:"
  Write-Host '  winget upgrade OpenJS.NodeJS.LTS'
  Write-Host '(or the LTS installer from https://nodejs.org). Then open a new PowerShell window and run this again.'
  exit 1
}
$dir = Join-Path $env:USERPROFILE '.shiplua\\bin'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$part = Join-Path $dir 'shiplua.mjs.download'
Invoke-WebRequest -UseBasicParsing -Uri '${origin}/cli/shiplua.mjs' -OutFile $part
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $part).Hash.ToLower() -ne '${SHIPLUA_CLI_SHA256}') { Remove-Item -LiteralPath $part -Force; throw 'The download did not match its checksum. Nothing was installed; try again.' }
Move-Item -LiteralPath $part -Destination (Join-Path $dir 'shiplua.mjs') -Force
Set-Content -LiteralPath (Join-Path $dir 'shiplua.cmd') -Value '@node "%USERPROFILE%\\.shiplua\\bin\\shiplua.mjs" %*'
Set-Content -LiteralPath (Join-Path $dir 'shiplua-mcp.cmd') -Value '@node "%USERPROFILE%\\.shiplua\\bin\\shiplua.mjs" mcp %*'
$path = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not ($path -split ';' | Where-Object { $_ -eq $dir })) { [Environment]::SetEnvironmentVariable('Path', "$path;$dir", 'User'); Write-Host 'Added ~\\.shiplua\\bin to your PATH. Open a new terminal to use it.' }
Write-Host 'shipLua CLI ${SHIPLUA_CLI_VERSION} is installed.'
Write-Host 'Next: open a new terminal and run shiplua. The first time it gives you a link to sign in.'
`;
}
