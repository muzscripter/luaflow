import { homedir } from 'node:os';
import { join } from 'node:path';
import { readLogin } from './credentials.js';

export const DEFAULT_SITE = 'https://shiplua.com';
export const DEFAULT_BRIDGE_PORT = 47615;

export interface CliConfig {
  /** The shipLua site: versions, downloads and the MCP endpoint (`/v1/mcp`). */
  site: string;
  /** A personal shipLua token: SHIPLUA_TOKEN, else the one `shiplua login` saved. */
  token: string | null;
  /** Where the token came from; null when signed out. */
  tokenSource: 'env' | 'login' | null;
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
  const safeSite = SAFE_ORIGIN.test(site) ? site : DEFAULT_SITE;
  const home = env.SHIPLUA_HOME?.trim() || join(homedir(), '.shiplua');
  const envToken = env.SHIPLUA_TOKEN?.trim() || null;
  const saved = envToken ? null : readLogin(home, safeSite);
  return {
    site: safeSite,
    token: envToken ?? saved?.token ?? null,
    tokenSource: envToken ? 'env' : saved ? 'login' : null,
    projectId: /^[0-9a-f-]{36}$/i.test(project) ? project : null,
    bridgePort: Number.isInteger(port) && port > 1024 && port < 65536 ? port : DEFAULT_BRIDGE_PORT,
    home,
    anthropicKey: env.ANTHROPIC_API_KEY?.trim() || null,
    aiCli: /^[A-Za-z0-9._/-]{1,100}$/.test(aiCli) ? aiCli : null,
    model: /^[a-z0-9.-]{3,64}$/.test(model) ? model : DEFAULT_MODEL,
  };
}
