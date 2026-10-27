import { describe, expect, it } from 'vitest';
import { addItems } from './work-sessions.service.js';

describe('addItems', () => {
  it('numbers new items and skips text already open', () => {
    const first = addItems([], ['Save data', 'Build UI']);
    expect(first.map((item) => item.id)).toEqual(['1', '2']);
    const second = addItems(
      first.map((item) => (item.id === '1' ? { ...item, done: true } : item)),
      ['build ui', 'Save data'],
    );
    // "Save data" was done, so it can come back as new work.
    expect(second.map((item) => `${item.id}:${item.text}:${item.done}`)).toEqual([
      '1:Save data:true',
      '2:Build UI:false',
      '3:Save data:false',
    ]);
  });

  it('drops the oldest finished item when full, and refuses when everything is open', () => {
    const full = addItems(
      [],
      Array.from({ length: 30 }, (_, i) => `Item ${i}`),
    );
    expect(() => addItems(full, ['One more'])).toThrow(/up to 30/);
    const withDone = full.map((item, i) => (i === 4 ? { ...item, done: true } : item));
    const next = addItems(withDone, ['One more']);
    expect(next).toHaveLength(30);
    expect(next.some((item) => item.text === 'Item 4')).toBe(false);
    expect(next.at(-1)?.id).toBe('31');
  });
});
