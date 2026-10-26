import { STUDIO_PLUGIN_TEMPLATE } from './generated/studio-plugin';

const SAFE_ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/;

/** Only plain origins go into downloaded files and scripts. */
export function safeOrigin(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? '').replace(/\/+$/, '');
  return SAFE_ORIGIN.test(trimmed) ? trimmed : fallback;
}

export function pluginFile(apiBase: string): string {
  return STUDIO_PLUGIN_TEMPLATE.replace(
    '__LUAFLOW_API_BASE__',
    safeOrigin(apiBase, 'http://localhost:4000'),
  );
}

export function windowsInstaller(origin: string): string {
  return `# Installs the LuaFlow plugin for Roblox Studio on Windows.
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'Roblox\\Plugins'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Invoke-WebRequest -UseBasicParsing -Uri '${origin}/studio/LuaFlow.rbxmx' -OutFile (Join-Path $dir 'LuaFlow.rbxmx')
Write-Host 'LuaFlow is installed. Restart Roblox Studio, then open the Plugins tab and click LuaFlow.'
`;
}

export function macInstaller(origin: string): string {
  return `#!/bin/sh
# Installs the LuaFlow plugin for Roblox Studio on macOS.
set -eu
dir="$HOME/Documents/Roblox/Plugins"
mkdir -p "$dir"
curl -fsSL '${origin}/studio/LuaFlow.rbxmx' -o "$dir/LuaFlow.rbxmx"
echo 'LuaFlow is installed. Restart Roblox Studio, then open the Plugins tab and click LuaFlow.'
`;
}
