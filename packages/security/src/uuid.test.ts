import { describe, expect, it } from 'vitest';
import { uuidv7 } from './uuid.js';

describe('uuidv7', () => {
  it('produces RFC 9562 v7 uuids', () => {
    expect(uuidv7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('is time ordered', () => {
    const a = uuidv7(1_000_000);
    const b = uuidv7(2_000_000);
    expect(a < b).toBe(true);
  });
});
