import { describe, expect, it } from 'vitest';
import { costMicros } from './pricing.js';

describe('costMicros', () => {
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
