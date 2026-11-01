import { describe, expect, it } from 'vitest';
import { AnthropicAgentModel } from './anthropic-model.js';

const sse = (events: [string, unknown][]) =>
  events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');

const message = {
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-haiku-5-5',
  content: [],
  stop_reason: null,
  stop_sequence: null,
  usage: { input_tokens: 12, output_tokens: 0 },
};

function fakeFetch(seen: { stream?: unknown }[]): typeof fetch {
  return ((_url: string, init?: RequestInit) => {
    const body = JSON.parse(init?.body as string) as { stream?: unknown };
    seen.push(body);
    if (body.stream) {
      const text = sse([
        ['message_start', { type: 'message_start', message }],
        [
          'content_block_start',
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        ],
        [
          'content_block_delta',
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Day 1 ' } },
        ],
        [
          'content_block_delta',
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'text_delta', text: 'is down.' },
          },
        ],
        ['content_block_stop', { type: 'content_block_stop', index: 0 }],
        [
          'message_delta',
          {
            type: 'message_delta',
            delta: { stop_reason: 'end_turn', stop_sequence: null },
            usage: { output_tokens: 5 },
          },
        ],
        ['message_stop', { type: 'message_stop' }],
      ]);
      return Promise.resolve(
        new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      );
    }
    return Promise.resolve(
      Response.json({
        ...message,
        content: [{ type: 'text', text: 'Day 1 is down.' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 12, output_tokens: 5 },
      }),
    );
  }) as typeof fetch;
}

const request = {
  system: 'Be brief.',
  messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'Why?' }] }],
  tools: [],
};

describe('AnthropicAgentModel', () => {
  it('streams text to onText and returns the same whole turn', async () => {
    const seen: { stream?: unknown }[] = [];
    const model = new AnthropicAgentModel({
      apiKey: 'test',
      model: 'claude-haiku-5-5',
      fetch: fakeFetch(seen),
    });
    const pieces: string[] = [];
    const result = await model.step({ ...request, onText: (text) => pieces.push(text) });
    expect(seen[0]?.stream).toBe(true);
    expect(pieces).toEqual(['Day 1 ', 'is down.']);
    expect(result.content).toEqual([{ type: 'text', text: 'Day 1 is down.' }]);
    expect(result.stopReason).toBe('end_turn');
    expect(result.outputTokens).toBe(5);

    const plain = await model.step(request);
    expect(seen[1]?.stream).toBeUndefined();
    expect(plain.content).toEqual(result.content);
  });
});
