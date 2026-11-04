import { describe, expect, it } from 'vitest';
import { parseRememberedModules } from './modules-memory.js';

describe('parseRememberedModules', () => {
  it('reads a saved list', () => {
    expect(parseRememberedModules('[["playbook",false],["market",true]]')).toEqual([
      { id: 'playbook', enabled: false, updatedAt: null },
      { id: 'market', enabled: true, updatedAt: null },
    ]);
  });
  it('ignores empty, broken or unknown data', () => {
    expect(parseRememberedModules(null)).toBeUndefined();
    expect(parseRememberedModules('{')).toBeUndefined();
    expect(parseRememberedModules('{"a":1}')).toBeUndefined();
    expect(parseRememberedModules('[["nope",true]]')).toBeUndefined();
    expect(parseRememberedModules('[["market","yes"]]')).toBeUndefined();
  });
});
