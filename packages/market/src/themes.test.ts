import { describe, expect, it } from 'vitest';
import { computeTags, terms, tokens } from './themes.js';

describe('tokens and terms', () => {
  it('strips emoji, badges and stopwords', () => {
    expect(tokens('🚲 [UPD] Bike Obby for the WIN! (NEW)')).toEqual(['bike', 'obby', 'win']);
  });

  it('folds synonyms, keeps pairs and lets a known pair replace its words', () => {
    expect(terms('BMX wheelie tycoon')).toEqual([
      'biking',
      'bmx wheelie',
      'wheelie',
      'wheelie tycoon',
      'tycoon',
    ]);
    expect(terms('Steal a Brain Rot')).toEqual(['steal', 'steal brain', 'brainrot']);
  });
});

describe('computeTags', () => {
  const games = [
    { id: '1', name: 'Bike Obby', description: 'Ride your bmx through the obby' },
    { id: '2', name: 'BMX Wheelie Simulator', description: 'Do wheelies' },
    { id: '3', name: 'Cycling Tycoon', description: 'Build a bike shop tycoon' },
    { id: '4', name: 'Escape the Tycoon', description: 'An escape obby' },
    { id: '5', name: 'Brainrot RNG', description: 'Roll brainrots' },
    { id: '6', name: 'Brain Rot Tycoon', description: 'Collect brainrot' },
    { id: '7', name: 'Steal a Brainrot', description: 'Steal them' },
    { id: '8', name: 'Zombie Escape', description: 'Escape the zombies' },
    { id: '9', name: 'Prison Escape', description: 'Escape' },
  ];

  it('tags shared themes, three at most, never a single game’s own words', () => {
    const tags = computeTags(games);
    expect(tags.get('2')).toContain('biking');
    expect(tags.get('5')).toContain('brainrot');
    expect(tags.get('8')).toContain('escape');
    for (const list of tags.values()) {
      expect(list.length).toBeLessThanOrEqual(3);
      expect(list).not.toContain('zombie');
    }
  });

  it('is empty for an empty corpus', () => {
    expect(computeTags([]).size).toBe(0);
  });
});
