import { describe, expect, it } from 'vitest';
import { anthropicBackend, creditsBackend, readAnthropicStream } from './chat.js';
import type { CliConfig } from './config.js';
import { Remote, RemoteError } from './remote.js';
import { LiveArea } from './screen.js';
import {
  errorAnswer,
  EXIT,
  exitCodeFor,
  scriptArgs,
  scriptOutput,
  type ScriptAnswer,
} from './script-mode.js';
import { readEvents } from './sse.js';
import { makePaint, streamPreview } from './tui.js';

const plain = makePaint(false);
const body = (text: string, chunk = 7) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      const bytes = new TextEncoder().encode(text);
      for (let i = 0; i < bytes.length; i += chunk) controller.enqueue(bytes.slice(i, i + chunk));
      controller.close();
    },
  });
const sse = (events: [string, unknown][]) =>
  events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');
const collect = async <T>(items: AsyncIterable<T>) => {
  const out: T[] = [];
  for await (const item of items) out.push(item);
  return out;
};

describe('server-sent events', () => {
  it('reads events split across chunks, skipping pings and bad data', async () => {
    const text = `: ping\n\n${sse([['text', { text: 'a' }]])}data: not json\n\n${sse([['done', { ok: 1 }]])}`;
    expect(await collect(readEvents(body(text, 3)))).toEqual([
      { event: 'text', data: { text: 'a' } },
      { event: 'done', data: { ok: 1 } },
    ]);
  });

  it('rebuilds a streamed Anthropic turn with text and a tool call', async () => {
    const pieces: string[] = [];
    const turn = await readAnthropicStream(
      body(
        sse([
          ['message_start', { message: { model: 'claude-haiku-5-5', usage: { input_tokens: 9 } } }],
          ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
          ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Reading ' } }],
          ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'it.' } }],
          [
            'content_block_start',
            { index: 1, content_block: { type: 'tool_use', id: 't1', name: 'read_source' } },
          ],
          [
            'content_block_delta',
            { index: 1, delta: { type: 'input_json_delta', partial_json: '{"path":' } },
          ],
          [
            'content_block_delta',
            { index: 1, delta: { type: 'input_json_delta', partial_json: '"A.B"}' } },
          ],
          ['message_delta', { usage: { output_tokens: 14 } }],
          ['message_stop', {}],
        ]),
      ),
      'fallback',
      (text) => pieces.push(text),
    );
    expect(pieces).toEqual(['Reading ', 'it.']);
    expect(turn).toEqual({
      content: [
        { type: 'text', text: 'Reading it.' },
        { type: 'tool_use', id: 't1', name: 'read_source', input: { path: 'A.B' } },
      ],
      model: 'claude-haiku-5-5',
      inputTokens: 9,
      outputTokens: 14,
      creditsLeft: null,
    });
  });

  it('asks Anthropic to stream only when someone listens', async () => {
    const sent: { stream?: unknown }[] = [];
    const fetcher = ((_url: string, init?: RequestInit) => {
      const request = JSON.parse(init?.body as string) as { stream?: unknown };
      sent.push(request);
      return Promise.resolve(
        request.stream
          ? new Response(
              body(
                sse([
                  ['content_block_start', { index: 0, content_block: { type: 'text' } }],
                  ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'hi' } }],
                ]),
              ),
              {
                headers: { 'content-type': 'text/event-stream' },
              },
            )
          : Response.json({ content: [{ type: 'text', text: 'hi' }], usage: {} }),
      );
    }) as typeof fetch;
    const backend = anthropicBackend('sk-ant-test', 'claude-haiku-5-5', fetcher);
    const pieces: string[] = [];
    const streamed = await backend.turn([], [], undefined, (text) => pieces.push(text));
    const whole = await backend.turn([], []);
    expect(sent.map((r) => r.stream)).toEqual([true, undefined]);
    expect(pieces).toEqual(['hi']);
    expect(streamed.content).toEqual(whole.content);
  });
});

describe('shipLua chat streaming', () => {
  const config = {
    site: 'https://shiplua.test',
    token: 'shiplua_x',
    tokenSource: 'env',
  } as CliConfig;
  const done = {
    content: [{ type: 'text', text: 'Hello there' }],
    stopReason: 'end_turn',
    model: 'claude-haiku-5-5',
    usage: { inputTokens: 1, outputTokens: 2 },
    credits: { used: 1, available: 99 },
    messages: { used: 1, limit: 10, resetsAt: '2026-12-01T00:00:00.000Z', counted: true },
    continuation: null,
  };

  it('passes text on as it comes and returns the finished turn', async () => {
    const urls: string[] = [];
    const fetcher = ((url: string) => {
      urls.push(url);
      return Promise.resolve(
        new Response(
          body(
            sse([
              ['text', { text: 'Hello ' }],
              ['text', { text: 'there' }],
              ['done', done],
            ]),
          ),
          {
            headers: { 'content-type': 'text/event-stream' },
          },
        ),
      );
    }) as typeof fetch;
    const remote = new Remote(config, fetcher);
    const pieces: string[] = [];
    const turn = await creditsBackend(remote).turn(
      [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      [],
      undefined,
      (text) => pieces.push(text),
    );
    expect(urls[0]).toBe('https://shiplua.test/v1/cli/chat/stream');
    expect(pieces).toEqual(['Hello ', 'there']);
    expect(turn.creditsLeft).toBe(99);
    expect(turn.messagesLeft).toBe(9);
  });

  it('keeps refusals as coded errors, and falls back on an older server', async () => {
    const refusing = (() =>
      Promise.resolve(
        Response.json(
          { error: { code: 'plan_limit_reached', message: 'Out of credits.' } },
          { status: 402 },
        ),
      )) as unknown as typeof fetch;
    await expect(
      new Remote(config, refusing).chatTurnStream([], [], () => undefined),
    ).rejects.toMatchObject({ status: 402, code: 'plan_limit_reached' });

    const urls: string[] = [];
    const old = ((url: string) => {
      urls.push(url);
      return Promise.resolve(
        url.endsWith('/stream') ? new Response('', { status: 404 }) : Response.json(done),
      );
    }) as typeof fetch;
    const remote = new Remote(config, old);
    await remote.chatTurnStream([], [], () => undefined);
    await remote.chatTurnStream([], [], () => undefined);
    expect(urls.map((url) => url.split('/v1/cli/')[1])).toEqual(['chat/stream', 'chat', 'chat']);

    const broken = (() =>
      Promise.resolve(
        new Response(
          body(
            sse([
              ['text', { text: 'Hal' }],
              ['error', { code: 'provider_unavailable', message: 'AI is busy.' }],
            ]),
          ),
          {
            headers: { 'content-type': 'text/event-stream' },
          },
        ),
      )) as unknown as typeof fetch;
    await expect(
      new Remote(config, broken).chatTurnStream([], [], () => undefined),
    ).rejects.toMatchObject({
      code: 'provider_unavailable',
    });
  });

  it('shows the newest lines of a streaming answer above the spinner', () => {
    const lines = streamPreview(
      Array.from({ length: 12 }, (_, i) => `line ${i}`).join('\n'),
      60,
      plain,
    );
    expect(lines).toHaveLength(8);
    expect(lines.at(-1)).toContain('line 11');
    expect(streamPreview('short', 60, plain)[0]).toContain('● short');
    const written: string[] = [];
    const live = new LiveArea({ write: (text) => written.push(text) }, () => ['footer']);
    live.start();
    live.setPreview(['  ● Hel']);
    expect(written.join('')).toContain('  ● Hel\nfooter');
    live.stop();
    live.start();
    expect(written.at(-2) ?? '').not.toContain('Hel');
  });
});

describe('script mode', () => {
  it('takes -p, --print and --json out of the arguments', () => {
    expect(scriptArgs(['-p', 'why?', '--json'])).toEqual({
      question: 'why?',
      json: true,
      rest: [],
    });
    expect(scriptArgs(['chat', '--print=hi'])).toEqual({
      question: 'hi',
      json: false,
      rest: ['chat'],
    });
    expect(scriptArgs(['chat', 'hello']).question).toBeNull();
    expect(scriptArgs(['-p']).question).toBe('');
  });

  it('maps failures to stable exit codes', () => {
    expect(exitCodeFor(new RemoteError(401, 'unauthorized', 'x'))).toBe(EXIT.auth);
    expect(exitCodeFor(new RemoteError(402, 'plan_limit_reached', 'x'))).toBe(EXIT.limit);
    expect(exitCodeFor(new Error('network'))).toBe(EXIT.failed);
    expect(errorAnswer(new RemoteError(402, 'plan_limit_reached', 'Out.'))).toEqual({
      code: 'plan_limit_reached',
      message: 'Out.',
    });
  });

  it('prints the answer alone, or one JSON line', () => {
    const result: ScriptAnswer = {
      ok: true,
      answer: 'D1 fell 2 points.\n',
      model: 'm',
      tokens: 3,
      creditsUsed: 1,
      creditsLeft: 9,
      toolsUsed: ['get_game_metrics'],
      changesNotApplied: 0,
      error: null,
    };
    expect(scriptOutput(result, { json: false })).toBe('D1 fell 2 points.\n');
    const json = scriptOutput(result, { json: true });
    expect(json.endsWith('\n')).toBe(true);
    expect(JSON.parse(json)).toMatchObject({ ok: true, toolsUsed: ['get_game_metrics'] });
  });
});
