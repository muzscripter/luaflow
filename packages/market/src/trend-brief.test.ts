import { describe, expect, it, vi } from 'vitest';
import { anthropicBriefWriter, estimateTokens, parseAnswer } from './trend-brief.js';

describe('parseAnswer', () => {
  it('reads the JSON even with words around it, and refuses anything else', () => {
    const json = '{"cards":[{"theme":"biking","title":"t","summary":"s","layout":"spark"}]}';
    expect(parseAnswer(`Here you go:\n${json}\nDone.`)?.cards).toHaveLength(1);
    expect(parseAnswer('no json here')).toBeNull();
    expect(parseAnswer('{"cards": "nope"}')).toBeNull();
    expect(parseAnswer('{not json}')).toBeNull();
  });

  it('estimates tokens at about four characters each', () => {
    expect(estimateTokens('x'.repeat(401))).toBe(101);
  });
});

describe('anthropicBriefWriter', () => {
  it('sends one capped request with the server key and no tools', async () => {
    const fetcher = vi.fn((_url: string, _init: RequestInit) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            model: 'claude-haiku-5-5',
            content: [{ type: 'text', text: '{"cards":[]}' }],
            usage: { input_tokens: 50, output_tokens: 7 },
          }),
        ),
      ),
    );
    const writer = anthropicBriefWriter(
      'sk-ant-server',
      'claude-haiku-5-5',
      fetcher as typeof fetch,
    );
    const result = await writer.write({ system: 's', user: 'u', maxTokens: 900 });
    const body = JSON.parse(fetcher.mock.calls[0]![1].body as string);
    expect(body).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 900 });
    expect(body.tools).toBeUndefined();
    expect(result).toEqual({
      text: '{"cards":[]}',
      inputTokens: 50,
      outputTokens: 7,
      model: 'claude-haiku-5-5',
    });
  });
});
