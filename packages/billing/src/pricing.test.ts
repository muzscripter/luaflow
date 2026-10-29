import { afterEach, describe, expect, it, vi } from 'vitest';
import { costMicros } from './pricing.js';

afterEach(() => vi.unstubAllEnvs());

describe('costMicros', () => {
  it('meters an operator-configured model from its token rate table', () => {
    vi.stubEnv(
      'AI_MODEL_RATES',
      JSON.stringify({ 'new-model': { input: 0.2, output: 0.6, cacheRead: 0.02 } }),
    );
    expect(
      costMicros({
        provider: 'anthropic',
        model: 'new-model',
        inputTokens: 1000,
        outputTokens: 100,
        cacheReadTokens: 100,
      }),
    ).toBe(262);
    vi.stubEnv('AI_MODEL_RATES', '{"new-model":{"input":-1,"output":0,"cacheRead":0}}');
    expect(() =>
      costMicros({ provider: 'anthropic', model: 'new-model', inputTokens: 10, outputTokens: 0 }),
    ).toThrow();
  });
  it('prices cache reads and the cache-write surcharge at the documented rates', () => {
    // Haiku 5.5: $0.10 input, $0.50 output, $0.01 cache read per MTok.
    expect(
      costMicros({
        provider: 'anthropic',
        model: 'claude-haiku-5-5',
        inputTokens: 1_000_000,
        outputTokens: 0,
        cacheReadTokens: 1_000_000,
      }),
    ).toBe(110_000);
    // Writes are already in inputTokens and add a quarter of the input rate.
    expect(
      costMicros({
        provider: 'anthropic',
        model: 'claude-opus-5-5',
        inputTokens: 1_000_000,
        outputTokens: 0,
        cacheWriteTokens: 1_000_000,
      }),
    ).toBe(5_000_000);
  });
});
