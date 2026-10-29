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
  it('keeps the WebGL sphere on capable devices, desktop included', () => {
    expect(prefersLiteSphere(base)).toBe(false);
    expect(prefersLiteSphere({ ...base, coarse: true })).toBe(false);
    expect(prefersLiteSphere({ ...base, cores: 2 })).toBe(false);
  });

  it('shows the flat strip for reduced motion, data saver, Brave and low-end phones', () => {
    expect(prefersLiteSphere({ ...base, reducedMotion: true })).toBe(true);
    expect(prefersLiteSphere({ ...base, saveData: true })).toBe(true);
    expect(prefersLiteSphere({ ...base, brave: true })).toBe(true);
    expect(prefersLiteSphere({ ...base, coarse: true, cores: 4 })).toBe(true);
    expect(prefersLiteSphere({ ...base, coarse: true, memoryGb: 2 })).toBe(true);
  });
});
