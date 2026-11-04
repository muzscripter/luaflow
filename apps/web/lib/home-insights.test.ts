import type { HomeInsightCardDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { evidenceHref } from './home-insights';

const href = (path = '') => `/app/studio${path}`;
const card = (evidencePath: string) => ({ evidencePath }) as HomeInsightCardDto;

describe('evidenceHref', () => {
  it('links only to studio pages', () => {
    expect(evidenceHref(card('/experiences/abc-1/engagement'), href)).toBe(
      '/app/studio/experiences/abc-1/engagement',
    );
    expect(evidenceHref(card('//evil.example/x'), href)).toBeNull();
    expect(evidenceHref(card('/updates/x?next=https://a.b'), href)).toBeNull();
  });
});
