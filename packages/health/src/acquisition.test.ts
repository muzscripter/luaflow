import { describe, expect, it } from 'vitest';
import {
  STARTER_STEPS,
  adviseFromMix,
  buildMix,
  classifySource,
  sourceLabel,
} from './acquisition.js';

const at = new Date('2026-10-27T00:00:00Z');

describe('classifySource', () => {
  it('groups Roblox source names however they are spelled', () => {
    expect(classifySource('Home recommendations')).toBe('home');
    expect(classifySource('HomeRecommendations')).toBe('home');
    expect(classifySource("Today's Picks")).toBe('home');
    expect(classifySource('Sponsored ads')).toBe('ads');
    expect(classifySource('SearchAds')).toBe('ads');
    expect(classifySource('Portal ads')).toBe('ads');
    expect(classifySource('Search')).toBe('search');
    expect(classifySource('Charts')).toBe('charts');
    expect(classifySource('Friends')).toBe('friends');
    expect(classifySource('Continue play')).toBe('returning');
    expect(classifySource('Teleport')).toBe('other');
  });

  it('labels camel case names as words', () => {
    expect(sourceLabel('SponsoredAds')).toBe('Sponsored ads');
    expect(sourceLabel('Home recommendations')).toBe('Home recommendations');
  });
});

describe('buildMix', () => {
  it('leaves returning players out of the shares', () => {
    const mix = buildMix(
      [
        { source: 'Continue play', players: 5000 },
        { source: 'Home recommendations', players: 600 },
        { source: 'Sponsored ads', players: 400 },
      ],
      28,
      at,
    );
    expect(mix.totalPlayers).toBe(1000);
    expect(mix.groups.map((g) => [g.group, g.share])).toEqual([
      ['home', 0.6],
      ['ads', 0.4],
    ]);
    expect(mix.sources[0]?.group).toBe('returning');
  });
});

describe('adviseFromMix', () => {
  const mix = (home: number, ads: number, other = 0) =>
    buildMix(
      [
        { source: 'Home recommendations', players: home },
        { source: 'Sponsored ads', players: ads },
        { source: 'Search', players: other },
      ],
      28,
      at,
    );

  it('says lower spend when Home brings clearly more than ads', () => {
    expect(adviseFromMix(mix(600, 200, 200), 'Obby').verdict).toBe('lower_ad_spend');
  });

  it('says ads carry growth when Home is weak', () => {
    expect(adviseFromMix(mix(50, 700, 250), 'Obby').verdict).toBe('ads_carry_growth');
  });

  it('keeps spend when the two are close', () => {
    expect(adviseFromMix(mix(350, 300, 350), 'Obby').verdict).toBe('keep_ad_spend');
  });

  it('suggests no ads or a small test when there is no ad traffic', () => {
    expect(adviseFromMix(mix(500, 0, 500), 'Obby').verdict).toBe('skip_ads');
    expect(adviseFromMix(mix(50, 0, 950), 'Obby').verdict).toBe('try_small_test');
  });

  it('waits for enough players and for any data at all', () => {
    expect(adviseFromMix(mix(50, 40, 10), 'Obby').verdict).toBe('collect_more_data');
    expect(adviseFromMix(null, 'Obby').verdict).toBe('no_source_data');
  });

  it('tells a new game to fix, playtest, then run a small test, never to wait for retention', () => {
    for (const result of [adviseFromMix(null, 'Obby'), adviseFromMix(mix(5, 0, 3), 'Obby')]) {
      expect(result.advice).toEqual(STARTER_STEPS);
      expect(result.advice.join(' ')).toMatch(/small sponsored ad test/);
      expect(`${result.headline} ${result.advice.join(' ')}`).not.toMatch(/20%/);
    }
  });
});
