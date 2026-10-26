const CODE_LETTERS = /[^BCDFGHJKLMNPQRSTVWXZ]/g;

/** Normalizes what someone types or pastes into the "ABCD-EFGH" shape Studio shows. */
export function formatStudioCode(input: string): string {
  const letters = input.toUpperCase().replace(CODE_LETTERS, '').slice(0, 8);
  return letters.length > 4 ? `${letters.slice(0, 4)}-${letters.slice(4)}` : letters;
}

/** What the settings page shows for installing the plugin from a terminal. */
export function installCommands(origin: string) {
  return {
    windows: `irm ${origin}/studio/install.ps1 | iex`,
    mac: `curl -fsSL ${origin}/studio/install.sh | sh`,
    download: `${origin}/studio/LuaFlow.rbxmx`,
  };
}
