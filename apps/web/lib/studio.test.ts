import { describe, expect, it } from 'vitest';
import { formatStudioCode } from './studio';

describe('formatStudioCode', () => {
  it('uppercases, drops other characters and adds the dash', () => {
    expect(formatStudioCode('bkfw qptm')).toBe('BKFW-QPTM');
    expect(formatStudioCode('BKFW-QPTM-extra')).toBe('BKFW-QPTM');
    expect(formatStudioCode('bkf')).toBe('BKF');
    expect(formatStudioCode('aeiou')).toBe('');
  });
});
