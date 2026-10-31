import { describe, expect, it } from 'vitest';
import {
  MESSAGE_LIMIT,
  combineStarter,
  fitsLimit,
  starterReserve,
  typedRoom,
} from './message-limit';

describe('message limit', () => {
  it('sends the typed text alone without a starter', () => {
    expect(combineStarter(null, 'hello')).toBe('hello');
    expect(typedRoom(null)).toBe(MESSAGE_LIMIT);
    expect(starterReserve(null)).toBe(0);
  });

  it('puts the starter first and reserves its room', () => {
    expect(combineStarter('Q?', 'more')).toBe('Q?\n\nmore');
    expect(combineStarter('Q?', '')).toBe('Q?');
    expect(typedRoom('Q?')).toBe(MESSAGE_LIMIT - 4);
  });

  it('never lets the typed room exceed what fits', () => {
    const starter = 'x'.repeat(100);
    const text = 'y'.repeat(typedRoom(starter));
    expect(combineStarter(starter, text).length).toBe(MESSAGE_LIMIT);
    expect(fitsLimit(starter, text)).toBe(true);
    expect(fitsLimit(starter, `${text}y`)).toBe(false);
  });

  it('has no room when the starter alone is too long', () => {
    const starter = 'x'.repeat(MESSAGE_LIMIT + 5);
    expect(typedRoom(starter)).toBe(0);
    expect(fitsLimit(starter, '')).toBe(false);
  });
});
