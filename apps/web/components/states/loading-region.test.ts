import { describe, expect, it } from 'vitest';
import { regionIsSilent } from './loading-region';

describe('regionIsSilent', () => {
  it('announces a top-level region', () => {
    expect(regionIsSilent(undefined, false)).toBe(false);
  });
  it('stays quiet when nested', () => {
    expect(regionIsSilent(undefined, true)).toBe(true);
  });
  it('honours an explicit silent prop either way', () => {
    expect(regionIsSilent(true, false)).toBe(true);
    expect(regionIsSilent(false, true)).toBe(false);
  });
});
