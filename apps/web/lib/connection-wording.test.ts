import { describe, expect, it } from 'vitest';
import { accessHeadline, DATA_ACCESS_LABEL, LINK_LABEL } from './connection-wording';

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

describe('accessHeadline', () => {
  const row = (state: Parameters<typeof accessHeadline>[0]['state'], group = false) => ({
    state,
    project: { name: 'REAL OR FAKE?' },
    owner: group ? ({ kind: 'group' } as const) : null,
    connection: { method: 'ROBLOX_OAUTH' as const },
  });

  it('says the one thing to do, naming the game', () => {
    expect(accessHeadline(row('missing_permission'))).toBe(
      'Almost there: re-approve on Roblox and tick “REAL OR FAKE?”.',
    );
    expect(accessHeadline(row('not_connected', true))).toBe(
      'Not connected yet: the group owner signs in with Roblox and ticks “REAL OR FAKE?”.',
    );
  });
});
