import { describe, expect, it } from 'vitest';
import { parseGrantedUniverses } from './roblox-http.js';

describe('OAuth granted universes', () => {
  it('reads string and numeric universe ids', () => {
    expect(
      parseGrantedUniverses({
        resource_infos: [
          { resources: { universe: { ids: ['42', 7, 'nope', 1.5] } } },
          { resources: { universe: { ids: ['42'] } } },
        ],
      }),
    ).toEqual(['42', '7']);
  });

  it('treats a star id as every experience', () => {
    expect(
      parseGrantedUniverses({
        resource_infos: [{ resources: { universe: { ids: ['*'] } } }],
      }),
    ).toBe('all');
  });

  it('reads a resources list that names the universe type', () => {
    expect(
      parseGrantedUniverses({
        resource_infos: [
          {
            resources: [
              { type: 'creator', ids: ['9'] },
              { type: 'universe', ids: [100] },
            ],
          },
        ],
      }),
    ).toEqual(['100']);
  });

  it('returns nothing when the body has no resource list', () => {
    expect(parseGrantedUniverses({})).toEqual([]);
    expect(parseGrantedUniverses(null)).toEqual([]);
  });
});
