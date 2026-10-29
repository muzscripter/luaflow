/**
 * "Connect your AI": the two ways to use AI with shipLua, the MCP settings for each AI tool, and
 * what the CLI needs plus fixes for what usually goes wrong. One copy, shown on the dashboard
 * (onboarding and the AI tools page), in the docs and in the Studio plugin (a Luau copy in
 * apps/studio-plugin/src/Help.luau; a test keeps them equal).
 */

export type AiPathId = 'own_tool' | 'shiplua_chat';

export interface AiPath {
  id: AiPathId;
  title: string;
  /** What it does, in one line. */
  does: string;
  /** What it costs and whose usage it uses. */
  cost: string;
  /** Not ready yet: shown, but marked as coming. */
  comingSoon?: string;
}

export const AI_PATHS: readonly AiPath[] = [
  {
    id: 'own_tool',
    title: 'Use your own AI tool',
    does: 'Codex, Claude Code, Cursor or any MCP tool reads your open place and proposes changes through the shipLua CLI.',
    cost: 'No shipLua charge. It runs on your AI tool’s own plan and usage.',
  },
  {
    id: 'shiplua_chat',
    title: 'Use the shipLua assistant',
    does: 'Chat with Claude about your game and let it propose changes, with your own Anthropic API key or shipLua credits.',
    cost: 'Your own key: Anthropic bills you for what you use. shipLua credits: included with Pro and the beta.',
    comingSoon:
      'Today it runs inside Studio (shipLua panel › Agent) with your own key. `shiplua chat` in your terminal, and shipLua credits, are coming soon.',
  },
] as const;

export type Shell = 'windows' | 'unix';

export interface McpSnippet {
  client: string;
  /** Where it goes: a terminal command, or the config file to edit. */
  where: string;
  code: string;
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

/**
 * How each AI tool starts the local shipLua MCP server (`shiplua-mcp`, from the CLI). On Windows
 * the command is a .cmd file, which most tools can only start through `cmd /c`.
 */
export function localMcpSnippets(shell: Shell): McpSnippet[] {
  const win = shell === 'windows';
  const run = win ? { command: 'cmd', args: ['/c', 'shiplua-mcp'] } : { command: 'shiplua-mcp' };
  const add = win ? 'cmd /c shiplua-mcp' : 'shiplua-mcp';
  return [
    {
      client: 'Claude Code',
      where: 'Terminal',
      code: `claude mcp add shiplua-studio -- ${add}`,
    },
    { client: 'Codex', where: 'Terminal', code: `codex mcp add shiplua-studio -- ${add}` },
    {
      client: 'Cursor',
      where: '.cursor/mcp.json in your project (or ~/.cursor/mcp.json)',
      code: json({ mcpServers: { 'shiplua-studio': run } }),
    },
    {
      client: 'Claude Desktop',
      where: 'Settings › Developer › Edit Config (claude_desktop_config.json)',
      code: json({ mcpServers: { 'shiplua-studio': run } }),
    },
    {
      client: 'VS Code',
      where: '.vscode/mcp.json in your project',
      code: json({ servers: { 'shiplua-studio': { type: 'stdio', ...run } } }),
    },
    {
      client: 'Any other MCP tool',
      where: 'Add a stdio server',
      code: win ? 'command: cmd   args: /c shiplua-mcp' : 'command: shiplua-mcp',
    },
  ];
}

export interface HelpItem {
  title: string;
  /** Plain steps; commands are written in backticks. */
  steps: readonly string[];
}

export const INSTALL_REQUIREMENTS: readonly HelpItem[] = [
  {
    title: 'Node.js 20 or newer',
    steps: [
      'Check with `node -v` in a terminal; it should say v20 or higher.',
      'Get the LTS version from https://nodejs.org, then open a new terminal.',
    ],
  },
  {
    title: 'PowerShell on Windows',
    steps: ['It comes with Windows: Start menu, type PowerShell.'],
  },
  {
    title: 'HTTP requests on in Roblox Studio',
    steps: [
      'Studio asks the first time the plugin connects; choose Allow.',
      'Or: Home › Game Settings › Security › Allow HTTP Requests.',
    ],
  },
] as const;

export const INSTALL_TROUBLESHOOTING: readonly HelpItem[] = [
  {
    title: 'Windows Security blocked the install',
    steps: [
      'Nothing harmful happened: Windows Security stops commands that download a script and run it straight from memory (`irm … | iex`), whatever the script does.',
      'Use the two-step install instead: the first command saves the installer and prints nothing, the second runs it. You can open the saved file in Notepad first.',
      'Keep Windows Security on; it does not need changing for this.',
    ],
  },
  {
    title: '“irm is not recognized” or “running scripts is disabled”',
    steps: [
      'Run the commands in PowerShell, not Command Prompt.',
      'If scripts are disabled for your account, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, answer Y, then try again.',
    ],
  },
  {
    title: '“shiplua is not recognized” after installing',
    steps: [
      'Close the terminal and open a new one: the installer added shipLua to your PATH, and only new windows see it.',
      'On Windows, check that %USERPROFILE%\\.shiplua\\bin is in your user Path.',
    ],
  },
  {
    title: 'macOS or Linux: “command not found: shiplua”',
    steps: [
      'Add it to your PATH: `echo \'export PATH="$HOME/.shiplua/bin:$PATH"\' >> ~/.zshrc` (or ~/.bashrc), then open a new terminal.',
    ],
  },
  {
    title: 'Node is missing or too old',
    steps: [
      'The installer says so and stops. Install the LTS version from https://nodejs.org, open a new terminal, and run the install again.',
    ],
  },
  {
    title: 'Checksum or download failed',
    steps: [
      'Run the install again; nothing was installed.',
      'If it keeps failing, a proxy, VPN or antivirus may be changing downloads: try another network or pause the VPN.',
    ],
  },
  {
    title: '`npm i -g shiplua` doesn’t work',
    steps: [
      'There is no npm package. Use the install commands from shipLua (the two Windows steps, or the curl line on macOS and Linux).',
    ],
  },
  {
    title: 'shipLua doesn’t show up in Codex, Claude Code or Cursor',
    steps: [
      'Restart the AI tool after adding shiplua-mcp; most read their MCP settings only at start.',
      'Check the config is in the right file (see the settings for your tool) and that `shiplua --version` works in a new terminal.',
      'On Windows, use the `cmd /c shiplua-mcp` form.',
    ],
  },
  {
    title: 'The plugin can’t reach the CLI',
    steps: [
      'Make sure `shiplua bridge` (or your AI tool with shiplua-mcp) is running, and enter the code it shows in shipLua panel › Agent.',
      'Turn on HTTP requests in Studio (Game Settings › Security).',
      'If a firewall asks about Node.js, allow it on private networks; the bridge only listens on this computer (127.0.0.1).',
    ],
  },
] as const;
