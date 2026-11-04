import { describe, expect, it } from 'vitest';
import { firstMinutes, playerPaths, stepLabel } from './first-minutes-math.js';

const e = (playerKey: string, category: string, name = '') => ({ playerKey, category, name });

describe('stepLabel', () => {
  it('names joins and purchases and keeps the start of a path', () => {
    expect(stepLabel('session_start', '')).toBe('Joined');
    expect(stepLabel('purchase', 'GamePass:123')).toBe('Bought something');
    expect(stepLabel('progression', 'Complete:Tutorial:Step3:x')).toBe('Complete: Tutorial: Step3');
    expect(stepLabel('design', 'Shop:Opened:Tab2')).toBe('Shop: Opened');
    expect(stepLabel('error', 'x')).toBeNull();
    expect(stepLabel('session_end', '')).toBeNull();
  });
});

describe('playerPaths', () => {
  it('keeps the first time each step happened, in order', () => {
    const paths = playerPaths([
      e('a', 'session_start'),
      e('a', 'design', 'Shop:Opened'),
      e('a', 'design', 'Shop:Opened'),
      e('a', 'purchase'),
    ]);
    expect(paths.get('a')).toEqual(['Joined', 'Shop: Opened', 'Bought something']);
  });
});

describe('firstMinutes', () => {
  it('walks the most common path and counts who stopped at each step', () => {
    const events = [
      ...['a', 'b', 'c', 'd'].map((p) => e(p, 'session_start')),
      ...['a', 'b', 'c'].map((p) => e(p, 'progression', 'Start:Tutorial')),
      ...['a', 'b'].map((p) => e(p, 'progression', 'Complete:Tutorial')),
      e('c', 'design', 'Shop:Opened'),
    ];
    // Six new players: d and two silent ones did nothing after joining (or nothing tracked).
    const r = firstMinutes(events, 6);
    expect(r.steps).toEqual([
      { label: 'Joined', players: 4, leftHere: 1 },
      { label: 'Start: Tutorial', players: 3, leftHere: 0 },
      { label: 'Complete: Tutorial', players: 2, leftHere: 2 },
    ]);
    expect(r.paths[0]).toEqual({
      steps: ['Joined', 'Start: Tutorial', 'Complete: Tutorial'],
      players: 2,
    });
    expect(r.medianSteps).toBe(2);
    expect(r.tooFewEvents).toBe(true);
  });

  it('is empty without new players', () => {
    expect(firstMinutes([], 0)).toEqual({
      steps: [],
      paths: [],
      medianSteps: 0,
      tooFewEvents: false,
    });
  });
});
