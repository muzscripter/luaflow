import { AGENT_READ_TOOL_NAMES, STARTER_ROLE_IDS } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { agentSlotsFor, starterRole } from './starter-roles.js';

describe('starter roles', () => {
  it('only read with tools Agents may use, run on a schedule and have a daily cap', () => {
    for (const id of STARTER_ROLE_IDS) {
      const role = starterRole(id);
      for (const read of role.reads) expect(AGENT_READ_TOOL_NAMES).toContain(read);
      expect(new Set(role.reads).size).toBe(role.reads.length);
      expect(role.schedule).not.toBe('NONE');
      expect(role.dailyCreditCap).toBeGreaterThan(0);
      expect(role.instructions.length).toBeLessThanOrEqual(2000);
    }
  });

  it('give Free no slots, paid plans some, and staff or beta the Pro amount', () => {
    expect(agentSlotsFor({ plan: 'FREE', tiers: [], unrestricted: false })).toBe(0);
    expect(agentSlotsFor({ plan: 'CREATOR', tiers: ['lite'], unrestricted: false })).toBe(4);
    expect(agentSlotsFor({ plan: 'FREE', tiers: [], unrestricted: true })).toBe(4);
    expect(agentSlotsFor({ plan: 'STUDIO', tiers: [], unrestricted: false }, { STUDIO: 2 })).toBe(
      2,
    );
  });
});
