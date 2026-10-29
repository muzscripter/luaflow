import { describe, expect, it } from 'vitest';
import { DATA_ACCESS_LABEL, LINK_LABEL } from './connection-wording';

describe('connection wording', () => {
  it('never uses the same words for a linked account and for data access', () => {
    const link = new Set(Object.values(LINK_LABEL));
    for (const label of Object.values(DATA_ACCESS_LABEL)) expect(link.has(label)).toBe(false);
  });

  it('no longer says a bare "Connected"', () => {
    const all = [...Object.values(LINK_LABEL), ...Object.values(DATA_ACCESS_LABEL)];
    expect(all).not.toContain('Connected');
  });
});
