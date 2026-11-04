import { expect, it } from 'vitest';
import { csvField, toCsv } from './csv';

it('quotes, escapes and defuses formulas', () => {
  expect(csvField('a,b')).toBe('"a,b"');
  expect(csvField('say "hi"')).toBe('"say ""hi"""');
  expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  expect(csvField(-5)).toBe('-5');
  expect(csvField(null)).toBe('');
  expect(toCsv(['Name', 'Robux'], [['VIP', 199]])).toBe('Name,Robux\r\nVIP,199\r\n');
});
