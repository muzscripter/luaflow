const CODE_LETTERS = /[^BCDFGHJKLMNPQRSTVWXZ]/g;

/** Normalizes what someone types or pastes into the "ABCD-EFGH" shape Studio shows. */
export function formatStudioCode(input: string): string {
  const letters = input.toUpperCase().replace(CODE_LETTERS, '').slice(0, 8);
  return letters.length > 4 ? `${letters.slice(0, 4)}-${letters.slice(4)}` : letters;
}

/** Where Studio loads local plugins from; the installers write to the same folders. */
export const PLUGIN_FOLDERS = {
  windows: '%LOCALAPPDATA%\\Roblox\\Plugins',
  mac: '~/Documents/Roblox/Plugins',
};

/**
 * What the settings page shows for installing the plugin: the file, a command per system, and a
 * prompt a member can hand their own coding agent (the same text the AI's get_setup_help gives).
 */
export function installCommands(origin: string) {
  const download = `${origin}/studio/ShipLua.rbxmx`;
  return {
    windows: `irm ${origin}/studio/install.ps1 -OutFile $env:TEMP\\shiplua-plugin-install.ps1\npowershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-plugin-install.ps1`,
    mac: `curl -fsSL ${origin}/studio/install.sh | sh`,
    download,
    agentPrompt: `Install the shipLua Roblox Studio plugin for me: download ${download} and save it as ShipLua.rbxmx in Roblox Studio's local Plugins folder (${PLUGIN_FOLDERS.windows} on Windows, ${PLUGIN_FOLDERS.mac} on macOS; create the folder if it is missing). Do not open the file in Studio. Then tell me to restart Roblox Studio and press Connect in the shipLua panel.`,
  };
}
