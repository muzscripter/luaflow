import { describe, expect, it, vi } from 'vitest';
import {
  anthropicBackend,
  creditsBackend,
  ownBackend,
  remoteTools,
  runAgent,
  statusLine,
  type Backend,
  type Message,
  type Turn,
} from './chat.js';
import { chatCommand } from './chat-command.js';
import { readConfig } from './config.js';
import type { LocalTool } from './mcp-stdio.js';
import { RemoteError, type Remote } from './remote.js';

const tool = (name: string, run: LocalTool['run']): LocalTool => ({
  name,
  title: name,
  description: `${name} tool`,
  inputSchema: { type: 'object', properties: {} },
  readOnly: true,
  run,
});

const scripted = (turns: Turn[]): Backend & { seen: Message[][] } => {
  const seen: Message[][] = [];
  return {
    label: 'shipLua credits',
    mode: 'credits',
    seen,
    turn: (messages) => {
      seen.push(structuredClone(messages));
      const next = turns.shift();
      if (!next) throw new Error('no more turns');
      return Promise.resolve(next);
    },
  };
};

const turn = (content: Turn['content'], creditsLeft: number | null = 90): Turn => ({
  content,
  model: 'claude-opus-5-5',
  inputTokens: 100,
  outputTokens: 20,
  creditsLeft,
});

describe('runAgent', () => {
  it('runs the tools the model asks for and returns their results, errors included', async () => {
    const backend = scripted([
      turn([
        { type: 'text', text: 'Checking the SDK.' },
        { type: 'tool_use', id: 't1', name: 'sdk_status', input: {} },
        { type: 'tool_use', id: 't2', name: 'broken', input: {} },
        { type: 'tool_use', id: 't3', name: 'missing', input: {} },
      ]),
      turn([{ type: 'text', text: 'The SDK is current.' }], 80),
    ]);
    const tools = [
      tool('sdk_status', () => Promise.resolve({ version: '0.2.0' })),
      tool('broken', () => Promise.reject(new Error('Studio is not connected.'))),
    ];
    const said: string[] = [];
    const messages: Message[] = [{ role: 'user', content: [{ type: 'text', text: 'SDK?' }] }];
    const run = await runAgent(backend, tools, messages, (text) => said.push(text));

    expect(said).toEqual(['Checking the SDK.', 'The SDK is current.']);
    expect(run).toEqual({
      tokens: 240,
      model: 'claude-opus-5-5',
      creditsLeft: 80,
      messagesLeft: null,
      tierLabel: null,
      counted: true,
    });
    const results = backend.seen[1]!.at(-1)!.content;
    expect(results).toEqual([
      { type: 'tool_result', tool_use_id: 't1', content: '{"version":"0.2.0"}' },
      {
        type: 'tool_result',
        tool_use_id: 't2',
        content: 'Studio is not connected.',
        is_error: true,
      },
      {
        type: 'tool_result',
        tool_use_id: 't3',
        content: 'There is no tool called missing.',
        is_error: true,
      },
    ]);
  });
});

describe('statusLine', () => {
  it('shows mode, model, tokens and credits left', () => {
    expect(
      statusLine({
        label: 'shipLua credits',
        model: 'claude-opus-5-5',
        tokens: 1234,
        creditsLeft: 812,
      }),
    ).toBe('[shipLua credits · claude-opus-5-5 · 1,234 tokens · 812 credits left]');
    expect(statusLine({ label: 'your key', model: 'm', tokens: 5, creditsLeft: null })).toBe(
      '[your key · m · 5 tokens · no credits used]',
    );
    expect(
      statusLine({
        label: 'shipLua credits',
        model: 'm',
        tokens: 5,
        creditsLeft: 90,
        messagesLeft: 1,
      }),
    ).toBe('[shipLua credits · m · 5 tokens · 1 message left this month · 90 credits left]');
    expect(
      statusLine({
        label: 'shipLua credits',
        model: 'm',
        tokens: 5,
        creditsLeft: 200,
        messagesLeft: 0,
        counted: false,
      }),
    ).toBe('[shipLua credits · m · 5 tokens · not counted]');
  });
});

describe('anthropicBackend', () => {
  it('sends the key only to Anthropic and maps text and tool calls', async () => {
    const fetcher = vi.fn((_url: string, _init: RequestInit) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            model: 'claude-opus-5-5',
            content: [
              { type: 'text', text: 'Hi' },
              { type: 'tool_use', id: 'a', name: 'get_funnel', input: { id: 1 } },
            ],
            usage: { input_tokens: 10, output_tokens: 3 },
          }),
        ),
      ),
    );
    const backend = anthropicBackend('sk-ant-test', 'claude-opus-5-5', fetcher as typeof fetch);
    const result = await backend.turn(
      [
        {
          role: 'assistant',
          content: [
            { type: 'opaque', value: { type: 'thinking' } },
            { type: 'text', text: 'x' },
          ],
        },
      ],
      [],
    );
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-ant-test');
    expect(JSON.parse(init.body as string).messages[0].content).toEqual([
      { type: 'text', text: 'x' },
    ]);
    expect(result).toEqual({
      content: [
        { type: 'text', text: 'Hi' },
        { type: 'tool_use', id: 'a', name: 'get_funnel', input: { id: 1 } },
      ],
      model: 'claude-opus-5-5',
      inputTokens: 10,
      outputTokens: 3,
      creditsLeft: null,
    });
  });
});

describe('own mode and tools', () => {
  it('uses the key, else the AI CLI, else says what to set', () => {
    expect('backend' in ownBackend(readConfig({ ANTHROPIC_API_KEY: 'k' }))).toBe(true);
    expect(ownBackend(readConfig({ SHIPLUA_AI_CLI: 'claude' }))).toEqual({ cli: 'claude' });
    expect(ownBackend(readConfig({ SHIPLUA_AI_CLI: 'rm -rf /' }))).toHaveProperty('error');
  });

  it('adds studio tools from shipLua MCP without shadowing local ones', () => {
    const remote = { callTool: vi.fn() } as unknown as Remote;
    const local = [tool('check_update', () => Promise.resolve(null))];
    const merged = remoteTools(
      remote,
      [
        { name: 'check_update', inputSchema: {} },
        { name: 'get_funnel', inputSchema: {}, annotations: { readOnlyHint: true } },
      ],
      local,
    );
    expect(merged.map((t) => [t.name, t.readOnly])).toEqual([['get_funnel', true]]);
  });
});

const bridge = () => ({
  tools: vi.fn(() => Promise.resolve([])),
  release: vi.fn(() => Promise.resolve()),
});

describe('chatCommand', () => {
  const status = (allowed: boolean, mode: 'credits' | 'own' = 'credits') => ({
    mode,
    plan: { id: 'FREE', name: 'Individual' },
    access: { allowed, reason: allowed ? null : 'shiplua chat is for beta testers and Pro.' },
    credits: {
      available: 3,
      spentThisPeriod: 0,
      hardCap: 500,
      periodEnd: '2026-11-30T00:00:00.000Z',
    },
    hostedModel: 'claude-opus-5-5',
  });

  it('refuses plans without CLI access', async () => {
    const remote = { aiStatus: () => Promise.resolve(status(false)) } as unknown as Remote;
    expect(await chatCommand(readConfig({}), remote, bridge(), 'hi', false)).toBe(1);
  });

  it('lets go of the bridge before handing the terminal to your AI CLI', async () => {
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const remote = { aiStatus: () => Promise.resolve(status(true, 'own')) } as unknown as Remote;
    const b = bridge();
    const config = readConfig({ SHIPLUA_AI_CLI: 'shiplua-test-missing-cli' });
    expect(await chatCommand(config, remote, b, 'hi', false)).toBe(1);
    expect(b.release).toHaveBeenCalledTimes(1);
    expect(b.tools).not.toHaveBeenCalled();
    out.mockRestore();
    err.mockRestore();
  });

  it('offers your own key when credits run out', async () => {
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const remote = {
      aiStatus: () => Promise.resolve(status(true)),
      listTools: () => Promise.resolve([]),
      chatTurn: () =>
        Promise.reject(
          new RemoteError(402, 'plan_limit_reached', 'This studio is out of AI credits.'),
        ),
    } as unknown as Remote;
    expect(await chatCommand(readConfig({}), remote, bridge(), 'hi', false)).toBe(1);
    const printed = out.mock.calls.map((c) => String(c[0])).join('');
    expect(printed).toContain('shiplua ai use own');
    out.mockRestore();
    err.mockRestore();
  });
});

describe('creditsBackend', () => {
  it('turns a hosted reply into the footer: plan and tier, messages and credits left', async () => {
    const remote = {
      chatTurn: () =>
        Promise.resolve({
          content: [{ type: 'text', text: 'Done.' }],
          stopReason: 'end_turn',
          model: 'claude-haiku-5-5',
          usage: { inputTokens: 10, outputTokens: 5 },
          credits: { used: 1, available: 186 },
          tier: { id: 'lite', name: 'shipLua Lite' },
          plan: 'Individual',
          messages: { used: 28, limit: 30, resetsAt: '2026-12-01T00:00:00Z' },
        }),
    } as unknown as Remote;
    const turn = await creditsBackend(remote).turn([], []);
    expect(turn).toMatchObject({
      tierLabel: 'Individual · shipLua Lite',
      messagesLeft: 2,
      creditsLeft: 186,
      counted: true,
    });
  });

  it('shows staff as not counted, with no messages left', async () => {
    const remote = {
      chatTurn: () =>
        Promise.resolve({
          content: [{ type: 'text', text: 'Done.' }],
          stopReason: 'end_turn',
          model: 'claude-haiku-5-5',
          usage: { inputTokens: 10, outputTokens: 5 },
          credits: { used: 0, available: 200 },
          tier: { id: 'lite', name: 'shipLua Lite' },
          plan: 'Individual',
          messages: { used: 0, limit: 0, resetsAt: '2026-12-01T00:00:00Z', counted: false },
        }),
    } as unknown as Remote;
    const turn = await creditsBackend(remote).turn([], []);
    expect(turn).toMatchObject({
      tierLabel: 'Staff · shipLua Lite',
      messagesLeft: null,
      counted: false,
    });
  });
});

describe('creditsBackend continuation', () => {
  it('sends the server token back with tool results only', async () => {
    const sent: (string | null | undefined)[] = [];
    const reply = (continuation: string | null) => ({
      content: [],
      stopReason: 'end_turn',
      model: 'm',
      usage: { inputTokens: 0, outputTokens: 0 },
      credits: { used: 0, available: 10 },
      messages: { used: 1, limit: 30, resetsAt: '2026-12-01T00:00:00Z' },
      continuation,
    });
    const replies = [reply('tok-1'), reply(null), reply(null)];
    const remote = {
      chatTurn: (_m: unknown, _t: unknown, _s: unknown, continuation?: string | null) => {
        sent.push(continuation);
        return Promise.resolve(replies.shift());
      },
    } as unknown as Remote;
    const backend = creditsBackend(remote);
    await backend.turn([{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], []);
    await backend.turn(
      [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] }],
      [],
    );
    await backend.turn([{ role: 'user', content: [{ type: 'text', text: 'next' }] }], []);
    expect(sent).toEqual([null, 'tok-1', null]);
  });
});
