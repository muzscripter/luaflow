import { describe, expect, it } from 'vitest';
import type { CliConfig } from './config.js';
import { Remote } from './remote.js';

const config: CliConfig = {
  site: 'https://shiplua.test',
  token: 'shiplua_test',
  projectId: null,
  bridgePort: 0,
  home: '/tmp',
  anthropicKey: null,
  aiCli: null,
  model: 'claude-opus-5-5',
};

const refusal = 'The shipLua CLI and shiplua chat are for beta testers and the Pro plan and up.';
const planRefused = (() =>
  Promise.resolve(
    new Response(JSON.stringify({ error: { code: 'plan_limit_reached', message: refusal } }), {
      status: 402,
      headers: { 'content-type': 'application/json' },
    }),
  )) as typeof fetch;

describe('Remote', () => {
  it("shows the server's plan message when the studio's plan has no CLI", async () => {
    const remote = new Remote(config, planRefused);
    await expect(remote.listTools()).rejects.toThrow(refusal);
    await expect(remote.callTool('get_briefing', {})).rejects.toThrow(refusal);
  });
});
