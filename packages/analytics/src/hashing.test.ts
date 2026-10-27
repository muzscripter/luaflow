import { describe, expect, it } from 'vitest';
import { bucketOf, playerKey } from './hashing.js';

describe('playerKey', () => {
  it('is stable, salted and never the raw id', () => {
    const salt = new Uint8Array(32).fill(7);
    const key = playerKey(salt, '123456');
    expect(key).toHaveLength(32);
    expect(playerKey(salt, '123456')).toBe(key);
    expect(playerKey(new Uint8Array(32).fill(8), '123456')).not.toBe(key);
    expect(key).not.toContain('123456');
  });
});

describe('bucketOf', () => {
  it('spreads players evenly and independently per key', () => {
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < 20_000; i++) counts[Math.floor(bucketOf('exp', `p${i}`) / 2500)]! += 1;
    for (const c of counts) expect(c).toBeGreaterThan(4500);
    expect(bucketOf('a', 'p1')).toBe(bucketOf('a', 'p1'));
  });
});
