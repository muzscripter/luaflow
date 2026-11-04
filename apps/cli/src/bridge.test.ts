import type { AddressInfo, Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { Bridge, BridgeError, normalizeCode } from './bridge.js';

const CODE = 'BCDF-GHJK';
let server: Server | null = null;

afterEach(() => {
  server?.close();
  server = null;
});

const seen: (string | null)[] = [];

async function start(pollWaitMs = 200) {
  const bridge = new Bridge(CODE, {
    pollWaitMs,
    info: () => ({ version: '0.1.0' }),
    onPluginVersion: (version) => seen.push(version),
  });
  server = await bridge.listen(0);
  const port = (server.address() as AddressInfo).port;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${port}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-shiplua-bridge': 'bcdfghjk', ...headers },
      body: JSON.stringify(body),
    });
  return { bridge, post };
}

describe('Studio bridge', () => {
  it('serves only the plugin that knows the code, and never a web page', async () => {
    const { post } = await start();
    expect((await post('/bridge/poll', {}, { 'x-shiplua-bridge': 'WRONGCOD' })).status).toBe(401);
    expect((await post('/bridge/poll', {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect(normalizeCode(' bcdf-ghjk ')).toBe('BCDFGHJK');
  });

  it('says how to connect when Studio has not polled', async () => {
    const { bridge } = await start();
    await expect(bridge.call('read_source', { path: 'X' })).rejects.toMatchObject({
      code: 'not_connected',
    });
  });

  it('hands a call to the polling plugin and returns its answer', async () => {
    const { bridge, post } = await start(5_000);
    const polling = post('/bridge/poll', {
      version: '0.8.0',
      place: { name: 'Obby', placeId: 1, gameId: 2 },
      mode: 'manual',
      signedIn: true,
    });
    // Let the poll reach the bridge and wait there.
    for (let i = 0; i < 50 && !bridge.connected; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(bridge.state()).toMatchObject({ connected: true, version: '0.8.0', mode: 'manual' });
    expect(seen).toContain('0.8.0');
    const answer = bridge.call('read_source', { path: 'ServerScriptService.Main' }, 5_000);
    const body = (await (await polling).json()) as {
      requests: { id: string; tool: string; args: unknown }[];
      cli: unknown;
    };
    expect(body.cli).toEqual({ version: '0.1.0' });
    expect(body.requests).toEqual([
      expect.objectContaining({ tool: 'read_source', args: { path: 'ServerScriptService.Main' } }),
    ]);
    const id = body.requests[0]?.id ?? '';
    expect(
      (await post('/bridge/result', { id, ok: true, result: { source: 'print(1)' } })).status,
    ).toBe(200);
    await expect(answer).resolves.toEqual({ source: 'print(1)' });
    expect((await post('/bridge/result', { id, ok: true })).status).toBe(404);
  });

  it('passes plugin failures through and ends an idle poll with no requests', async () => {
    const { bridge, post } = await start(100);
    expect(await (await post('/bridge/poll', {})).json()).toMatchObject({ requests: [] });
    const answer = bridge.call('apply_changes', {}, 5_000);
    const settled = answer.catch((error: unknown) => error);
    const { requests } = (await (await post('/bridge/poll', {})).json()) as {
      requests: { id: string }[];
    };
    await post('/bridge/result', {
      id: requests[0]?.id,
      ok: false,
      error: 'Script injection is off.',
    });
    const error = await settled;
    expect(error).toBeInstanceOf(BridgeError);
    expect((error as Error).message).toBe('Script injection is off.');
    expect(bridge.idleFor(0)).toBe(true);
  });
});
