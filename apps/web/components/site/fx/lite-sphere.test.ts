import { describe, expect, it } from 'vitest';
import { prefersLiteSphere } from './lite-sphere';

const base = {
  reducedMotion: false,
  saveData: false,
  brave: false,
  coarse: false,
  cores: 8,
  memoryGb: 8,
};

describe('prefersLiteSphere', () => {
  it('keeps the WebGL sphere on capable devices, Brave and reduced motion included', () => {
    expect(prefersLiteSphere(base)).toBe(false);
    expect(prefersLiteSphere({ ...base, coarse: true })).toBe(false);
    expect(prefersLiteSphere({ ...base, coarse: true, cores: 4 })).toBe(false);
    expect(prefersLiteSphere({ ...base, brave: true })).toBe(false);
    expect(prefersLiteSphere({ ...base, reducedMotion: true })).toBe(false);
  });

  it('shows the flat strip for data saver and very low-memory phones', () => {
    expect(prefersLiteSphere({ ...base, saveData: true })).toBe(true);
    expect(prefersLiteSphere({ ...base, coarse: true, memoryGb: 2 })).toBe(true);
  });
});
