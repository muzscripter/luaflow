import { homedir } from 'node:os';
import { join } from 'node:path';

export const DEFAULT_SITE = 'https://shiplua.com';
export const DEFAULT_BRIDGE_PORT = 47615;

export interface CliConfig {
  /** The shipLua site: versions, downloads and the MCP endpoint (`/v1/mcp`). */
  site: string;
  /** A personal shipLua MCP token (Settings › Studio › AI tools). Optional. */
  token: string | null;
  /** The experience to work on when the token's studio has several. */
  projectId: string | null;
  bridgePort: number;
  /** Where the bridge key and update state live. */
  home: string;
  /** Own-key mode: the member's Anthropic key, sent only to Anthropic, never to shipLua. */
  anthropicKey: string | null;
  /** Own-key mode without a key: an AI CLI the member already uses (e.g. "claude"). */
  aiCli: string | null;
  /** The model own-key mode asks for. */
  model: string;
}

export const DEFAULT_MODEL = 'claude-opus-5-5';

const SAFE_ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/;

export function readConfig(env: NodeJS.ProcessEnv = process.env): CliConfig {
  const site = (env.SHIPLUA_URL ?? DEFAULT_SITE).trim().replace(/\/+$/, '');
  const port = Number(env.SHIPLUA_BRIDGE_PORT ?? DEFAULT_BRIDGE_PORT);
  const project = env.SHIPLUA_PROJECT_ID?.trim() ?? '';
  const aiCli = env.SHIPLUA_AI_CLI?.trim() ?? '';
  const model = env.SHIPLUA_MODEL?.trim() ?? '';
  return {
    site: SAFE_ORIGIN.test(site) ? site : DEFAULT_SITE,
    token: env.SHIPLUA_TOKEN?.trim() || null,
    projectId: /^[0-9a-f-]{36}$/i.test(project) ? project : null,
    bridgePort: Number.isInteger(port) && port > 1024 && port < 65536 ? port : DEFAULT_BRIDGE_PORT,
    home: env.SHIPLUA_HOME?.trim() || join(homedir(), '.shiplua'),
    anthropicKey: env.ANTHROPIC_API_KEY?.trim() || null,
    aiCli: /^[A-Za-z0-9._/-]{1,100}$/.test(aiCli) ? aiCli : null,
    model: /^[a-z0-9.-]{3,64}$/.test(model) ? model : DEFAULT_MODEL,
  };
}
