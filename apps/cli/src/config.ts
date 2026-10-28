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
}

const SAFE_ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/;

export function readConfig(env: NodeJS.ProcessEnv = process.env): CliConfig {
  const site = (env.SHIPLUA_URL ?? DEFAULT_SITE).trim().replace(/\/+$/, '');
  const port = Number(env.SHIPLUA_BRIDGE_PORT ?? DEFAULT_BRIDGE_PORT);
  const project = env.SHIPLUA_PROJECT_ID?.trim() ?? '';
  return {
    site: SAFE_ORIGIN.test(site) ? site : DEFAULT_SITE,
    token: env.SHIPLUA_TOKEN?.trim() || null,
    projectId: /^[0-9a-f-]{36}$/i.test(project) ? project : null,
    bridgePort: Number.isInteger(port) && port > 1024 && port < 65536 ? port : DEFAULT_BRIDGE_PORT,
    home: env.SHIPLUA_HOME?.trim() || join(homedir(), '.shiplua'),
  };
}
