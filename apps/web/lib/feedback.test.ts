import { describe, expect, it } from 'vitest';
import { parseCsv, splitCsv, splitPasted } from './feedback';

describe('feedback splitting', () => {
  it('uses blank lines as separators when present, else lines', () => {
    expect(splitPasted('too hard\nlove it\n\nokay')).toEqual(['too hard love it', 'okay']);
    expect(splitPasted('too hard\r\nlove it\n  \nyo')).toEqual(['too hard love it']);
    expect(splitPasted('one comment\nanother one')).toEqual(['one comment', 'another one']);
  });

  it('reads quoted CSV fields', () => {
    expect(parseCsv('a,b\n"x, ""y""","line\nbreak"\n')).toEqual([
      ['a', 'b'],
      ['x, "y"', 'line\nbreak'],
    ]);
  });

  it('picks the feedback and date columns by header', () => {
    const csv =
      'User,Date,Message\nbob,2026-10-20,"Stage 7 is unfair"\namy,bad date,"More pets please"\n';
    expect(splitCsv(csv)).toEqual([
      { body: 'Stage 7 is unfair', receivedOn: '2026-10-20' },
      { body: 'More pets please', receivedOn: null },
    ]);
  });

  it('falls back to the longest column without a known header', () => {
    expect(splitCsv('1,This game needs trading\n2,Lag on mobile is bad')).toEqual([
      { body: 'This game needs trading', receivedOn: null },
      { body: 'Lag on mobile is bad', receivedOn: null },
    ]);
  });
});
