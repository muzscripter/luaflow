import type { AgentTokenDto } from '@luaflow/contracts';

/**
 * How to add, remove and check ShipLua's MCP server in each coding agent, for PowerShell on Windows
 * and for a macOS or Linux shell. Written from each client's own MCP documentation (checked
 * October 2026). Every client connects over Streamable HTTP with a personal token in the
 * Authorization header; ShipLua does not offer OAuth sign-in for MCP yet.
 */

export type ClientId = 'claude' | 'codex' | 'cursor' | 'vscode';
export type Shell = 'windows' | 'unix';

export const SHELL_LABEL: Record<Shell, string> = {
  windows: 'Windows (PowerShell)',
  unix: 'macOS or Linux',
};

export interface Step {
  /** What to do, in a sentence. */
  text: string;
  /** Copyable text for the step. */
  code?: string;
  codeLabel?: string;
}

export interface Client {
  id: ClientId;
  name: string;
  description: string;
  method: string;
  verify: string;
  trouble: string[];
}

export const CLIENTS: Client[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    description: 'Anthropic’s coding agent in your terminal.',
    method: 'One terminal command',
    verify: 'In Claude Code, type /mcp. ShipLua should be listed as connected.',
    trouble: [
      'If /mcp shows it failed, the old entry may still be there. Run the remove step below, then the command again.',
      'The command adds ShipLua for every project (--scope user). An older entry added inside one project folder can hide it; remove that one too.',
    ],
  },
  {
    id: 'codex',
    name: 'Codex',
    description: 'OpenAI’s coding agent, in the terminal or the IDE extension.',
    method: 'A block in config.toml',
    verify: 'Run codex mcp list. ShipLua should be listed; ask Codex to call get_studio.',
    trouble: [
      'If Codex says the server needs a token, SHIPLUA_TOKEN is not set in the terminal Codex started from. Open a new terminal after setting it.',
    ],
  },
  {
    id: 'cursor',
    name: 'Cursor',
    description: 'The AI code editor.',
    method: 'Install link or mcp.json',
    verify: 'Open Cursor Settings, then MCP. ShipLua should show its tools with a green dot.',
    trouble: [
      'Cursor reads SHIPLUA_TOKEN when it starts. Quit it completely (not just the window) and open it again.',
    ],
  },
  {
    id: 'vscode',
    name: 'VS Code',
    description: 'Visual Studio Code with GitHub Copilot agent mode.',
    method: 'A .vscode/mcp.json file',
    verify: 'Run “MCP: List Servers” from the command palette. ShipLua should be running.',
    trouble: [
      'To enter a different token, run “MCP: Reset Cached Tools” and start the server again.',
    ],
  },
];

const CODEX_CONFIG: Record<Shell, string> = {
  windows: '%USERPROFILE%\\.codex\\config.toml',
  unix: '~/.codex/config.toml',
};
const CURSOR_CONFIG: Record<Shell, string> = {
  windows: '%USERPROFILE%\\.cursor\\mcp.json',
  unix: '~/.cursor/mcp.json',
};

/** Sets SHIPLUA_TOKEN for new terminals and apps. */
function setTokenVariable(shell: Shell, secret: string): Step {
  return shell === 'windows'
    ? {
        text: 'Save the token as a user environment variable, then open a new PowerShell window.',
        codeLabel: 'PowerShell command',
        code: `setx SHIPLUA_TOKEN "${secret}"`,
      }
    : {
        text: 'Add this line to ~/.zshrc (macOS) or ~/.bashrc (Linux), then open a new terminal.',
        codeLabel: 'environment variable',
        code: `export SHIPLUA_TOKEN="${secret}"`,
      };
}

function clearTokenVariable(shell: Shell): Step {
  return shell === 'windows'
    ? {
        text: 'Clear the saved token variable.',
        codeLabel: 'PowerShell command',
        code: `[Environment]::SetEnvironmentVariable('SHIPLUA_TOKEN', $null, 'User')`,
      }
    : { text: 'Delete the export SHIPLUA_TOKEN line from ~/.zshrc or ~/.bashrc.' };
}

export function cursorServer(url: string) {
  return { url, headers: { Authorization: 'Bearer ${env:SHIPLUA_TOKEN}' } };
}

/** Cursor's documented install link: the server config as base64 JSON. It holds no secret. */
export function cursorInstallLink(url: string): string {
  const config = btoa(JSON.stringify(cursorServer(url)));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=shiplua&config=${encodeURIComponent(config)}`;
}

function vscodeConfig(url: string): string {
  return JSON.stringify(
    {
      servers: {
        shiplua: {
          type: 'http',
          url,
          headers: { Authorization: 'Bearer ${input:shiplua-token}' },
        },
      },
      inputs: [
        { type: 'promptString', id: 'shiplua-token', description: 'ShipLua token', password: true },
      ],
    },
    null,
    2,
  );
}

const claudeAdd = (url: string, secret: string) =>
  `claude mcp add --transport http --scope user shiplua ${url} --header "Authorization: Bearer ${secret}"`;

/** Steps to add ShipLua with a new token. */
export function installSteps(id: ClientId, shell: Shell, url: string, secret: string): Step[] {
  switch (id) {
    case 'claude':
      return [
        {
          text:
            shell === 'windows'
              ? 'Run this in PowerShell. It clears any old ShipLua entry, then adds ShipLua for all your projects.'
              : 'Run this in your terminal. It clears any old ShipLua entry, then adds ShipLua for all your projects.',
          codeLabel: 'Claude Code command',
          code: `${claudeRemoveAll(shell)}\n${claudeAdd(url, secret)}`,
        },
      ];
    case 'codex':
      return [
        setTokenVariable(shell, secret),
        {
          text: `Add this to ${CODEX_CONFIG[shell]} (create the file if it is missing). If a [mcp_servers.shiplua] block is already there, replace it.`,
          codeLabel: 'Codex config',
          code: `[mcp_servers.shiplua]\nurl = "${url}"\nbearer_token_env_var = "SHIPLUA_TOKEN"`,
        },
      ];
    case 'cursor':
      return [
        setTokenVariable(shell, secret),
        {
          text: `Then use the Add to Cursor button below, or put this in .cursor/mcp.json in your project (or ${CURSOR_CONFIG[shell]} for every project). Quit and reopen Cursor so it sees the token.`,
          codeLabel: 'Cursor mcp.json',
          code: JSON.stringify({ mcpServers: { shiplua: cursorServer(url) } }, null, 2),
        },
      ];
    case 'vscode':
      return [
        {
          text: 'Create .vscode/mcp.json in your project with this. VS Code asks for the token the first time and keeps it in its secret storage.',
          codeLabel: 'VS Code mcp.json',
          code: vscodeConfig(url),
        },
        {
          text: 'When VS Code asks for the ShipLua token, paste this.',
          codeLabel: 'token',
          code: secret,
        },
      ];
  }
}

/** Removes ShipLua from both scopes it may have been added to. Missing entries are not an error. */
function claudeRemoveAll(shell: Shell): string {
  const quiet = shell === 'windows' ? '2>$null' : '2>/dev/null';
  return `claude mcp remove shiplua --scope user ${quiet}; claude mcp remove shiplua --scope local ${quiet}`;
}

/** Steps to take ShipLua out of a client, so a revoked token isn't left behind. */
export function removeSteps(id: ClientId, shell: Shell): Step[] {
  switch (id) {
    case 'claude':
      return [
        {
          text: 'Run this. If you added ShipLua inside a project folder, run it from that folder too.',
          codeLabel: 'remove command',
          code: claudeRemoveAll(shell),
        },
      ];
    case 'codex':
      return [
        {
          text: `Remove the server, or delete the [mcp_servers.shiplua] block from ${CODEX_CONFIG[shell]}.`,
          codeLabel: 'remove command',
          code: 'codex mcp remove shiplua',
        },
        clearTokenVariable(shell),
      ];
    case 'cursor':
      return [
        {
          text: `Delete the “shiplua” entry from .cursor/mcp.json and ${CURSOR_CONFIG[shell]}, or remove it in Cursor Settings, MCP.`,
        },
        clearTokenVariable(shell),
      ];
    case 'vscode':
      return [
        {
          text: 'Delete the “shiplua” entry from .vscode/mcp.json, then run “MCP: Reset Cached Tools” from the command palette.',
        },
      ];
  }
}

/**
 * A prompt the person pastes into the coding agent itself, which then sets ShipLua up. It holds the
 * token, so it is meant for that one tool only.
 */
export function installPrompt(id: ClientId, shell: Shell, url: string, secret: string): string {
  const client = CLIENTS.find((c) => c.id === id)!;
  const os = shell === 'windows' ? 'Windows, using PowerShell' : 'macOS or Linux';
  const lines = [
    `Set up the ShipLua MCP server in ${client.name} on this computer (${os}).`,
    '',
    `Server name: shiplua`,
    `URL: ${url} (Streamable HTTP)`,
    `Token: ${secret}`,
    `Send the token as the header "Authorization: Bearer <token>".`,
    '',
    'Steps:',
    `1. Remove any existing "shiplua" server first, so an old or revoked token is not left behind:`,
    ...removeSteps(id, shell).map(
      (step) => `   - ${step.text}${step.code ? ` Command: ${step.code}` : ''}`,
    ),
    `2. Add it:`,
    ...installSteps(id, shell, url, secret).map(
      (step) => `   - ${step.text}${step.code ? `\n\n${indent(step.code)}\n` : ''}`,
    ),
    `3. Check it worked: ${client.verify} Then call the get_studio tool and tell me the studio name.`,
    '',
    'Rules: never write the token into a file inside a git repository, never print it back to me, and do not change any other MCP servers. If a step needs me (restarting the app, a prompt for the token), tell me exactly what to do.',
  ];
  return lines.join('\n');
}

function indent(code: string): string {
  return code
    .split('\n')
    .map((line) => `     ${line}`)
    .join('\n');
}

export const tokensFor = (client: Client, tokens: AgentTokenDto[]) =>
  tokens.filter((token) => token.label.toLowerCase().startsWith(client.name.toLowerCase()));

export type Connection =
  | { kind: 'stale'; label: string; rejectedAt: string }
  | { kind: 'connected'; usedAt: string }
  | { kind: 'waiting' }
  | { kind: 'disconnected' }
  | { kind: 'none' };

/**
 * What a client's card says, from its tokens. A token that worked is "connected"; a revoked or
 * expired token that a tool is still sending is called out, because that tool keeps failing until
 * its old entry is removed.
 */
export function connectionOf(client: Client, tokens: AgentTokenDto[]): Connection {
  const mine = tokensFor(client, tokens);
  const active = mine.filter((token) => token.status === 'ACTIVE');
  const used = latest(active.map((token) => token.lastUsedAt));
  const stale = mine
    .filter((token) => token.status !== 'ACTIVE' && token.lastRejectedAt !== null)
    .sort((a, b) => (a.lastRejectedAt! < b.lastRejectedAt! ? 1 : -1))[0];
  // A dead token sent after the last good call means the tool is still on the old entry.
  if (stale && (!used || stale.lastRejectedAt! > used)) {
    return { kind: 'stale', label: stale.label, rejectedAt: stale.lastRejectedAt! };
  }
  if (used) return { kind: 'connected', usedAt: used };
  if (active.length > 0) return { kind: 'waiting' };
  if (mine.length > 0) return { kind: 'disconnected' };
  return { kind: 'none' };
}

function latest(values: (string | null)[]): string | undefined {
  return values
    .filter((value): value is string => value !== null)
    .sort()
    .at(-1);
}
