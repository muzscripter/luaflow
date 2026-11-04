import { createHash } from 'node:crypto';
import { STUDIO_PLUGIN_TEMPLATE } from './generated/studio-plugin';

const SAFE_ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/;

/** Only plain origins go into downloaded files and scripts. */
export function safeOrigin(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? '').replace(/\/+$/, '');
  if (trimmed === 'https://luaflow-web.onrender.com') return 'https://shiplua.com';
  return SAFE_ORIGIN.test(trimmed) ? trimmed : fallback;
}

const first = (value: string | null) => value?.split(',')[0]?.trim() || null;

/**
 * The address people reached the site at. Behind a proxy such as Render's, `nextUrl.origin` is
 * the server's own listen address (https://localhost:3000), so read the forwarded host instead.
 */
export function publicOrigin(request: Request, fallback = 'http://localhost:3000'): string {
  const url = new URL(request.url);
  const host = first(request.headers.get('x-forwarded-host')) ?? first(request.headers.get('host'));
  const proto = first(request.headers.get('x-forwarded-proto')) ?? url.protocol.replace(':', '');
  return safeOrigin(host ? `${proto}://${host}` : url.origin, fallback);
}

/** The plugin pointed at an API, and at the site it checks for a newer version of itself. */
export function pluginFile(apiBase: string, siteBase = ''): string {
  return STUDIO_PLUGIN_TEMPLATE.replace(
    '__SHIPLUA_API_BASE__',
    safeOrigin(apiBase, 'http://localhost:4000'),
  ).replace('__SHIPLUA_SITE_BASE__', safeOrigin(siteBase, ''));
}

/** The plugin file exactly as this deployment serves it: the download and its checksum share this. */
export function servedPlugin(request: Request): string {
  const site = publicOrigin(request);
  return pluginFile(process.env.NEXT_PUBLIC_API_ORIGIN ?? site, site);
}

/** The SDK's files with the API address filled into Config.DEFAULT_ENDPOINT. */
export function sdkWithEndpoint<T extends { files: Record<string, string> }>(
  sdk: T,
  apiBase: string,
): T {
  const endpoint = safeOrigin(apiBase, '');
  if (!endpoint) return sdk;
  const files: Record<string, string> = {};
  for (const [name, source] of Object.entries(sdk.files)) {
    files[name] = source.replaceAll('"__SHIPLUA_API_BASE__"', JSON.stringify(endpoint));
  }
  return { ...sdk, files };
}

/** The SDK as this deployment serves it: pointed at the same API as the plugin. */
export function servedSdk<T extends { files: Record<string, string> }>(
  sdk: T,
  request: Request,
): T {
  const site = publicOrigin(request);
  return sdkWithEndpoint(sdk, process.env.NEXT_PUBLIC_API_ORIGIN ?? site);
}

export const sha256Hex = (text: string) => createHash('sha256').update(text).digest('hex');

// Older builds were called LuaFlow, and browsers save repeat downloads as "shipLua (1)".
// Two copies in the folder load twice, so the installers remove them first.
const OLD_PLUGIN_FILES = ['LuaFlow.rbxmx', 'LuaFlow.rbxm', 'ShipLua.rbxm'];

export function windowsInstaller(origin: string): string {
  return `# Installs the shipLua plugin for Roblox Studio on Windows.
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'Roblox\\Plugins'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
foreach ($name in @(${OLD_PLUGIN_FILES.map((name) => `'${name}'`).join(', ')})) {
  $old = Join-Path $dir $name
  if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Force; Write-Host "Removed old $name" }
}
Get-ChildItem -LiteralPath $dir -Filter 'ShipLua (*).rbxmx' | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force; Write-Host "Removed duplicate $($_.Name)" }
$part = Join-Path $dir 'ShipLua.rbxmx.download'
Invoke-WebRequest -UseBasicParsing -Uri '${origin}/studio/ShipLua.rbxmx' -OutFile $part
if ((Get-Item -LiteralPath $part).Length -eq 0) { Remove-Item -LiteralPath $part -Force; throw 'The download was empty. Try again.' }
Move-Item -LiteralPath $part -Destination (Join-Path $dir 'ShipLua.rbxmx') -Force
Write-Host 'shipLua is installed.'
Write-Host 'Restart Roblox Studio: close every Studio window, then open it again. The shipLua panel opens by itself the first time; later, find it under Plugins > Open shipLua.'
`;
}

export function macInstaller(origin: string): string {
  return `#!/bin/sh
# Installs the shipLua plugin for Roblox Studio on macOS.
set -eu
dir="$HOME/Documents/Roblox/Plugins"
mkdir -p "$dir"
for name in ${OLD_PLUGIN_FILES.join(' ')}; do
  if [ -e "$dir/$name" ]; then rm -f "$dir/$name"; echo "Removed old $name"; fi
done
for copy in "$dir"/'ShipLua ('*').rbxmx'; do
  if [ -e "$copy" ]; then rm -f "$copy"; echo "Removed duplicate $(basename "$copy")"; fi
done
curl -fsSL '${origin}/studio/ShipLua.rbxmx' -o "$dir/ShipLua.rbxmx.download"
if [ ! -s "$dir/ShipLua.rbxmx.download" ]; then rm -f "$dir/ShipLua.rbxmx.download"; echo 'The download was empty. Try again.' >&2; exit 1; fi
mv -f "$dir/ShipLua.rbxmx.download" "$dir/ShipLua.rbxmx"
echo 'shipLua is installed.'
echo 'Restart Roblox Studio: quit Studio fully, then open it again. The shipLua panel opens by itself the first time; later, find it under Plugins > Open shipLua.'
`;
}
