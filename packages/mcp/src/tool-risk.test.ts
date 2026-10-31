import { authorize, needsHumanApproval, riskOf } from '@luaflow/policy';
import { describe, expect, it } from 'vitest';
import { buildTools, type ToolDependencies } from './tools.js';

/** Every optional port present, so the list holds every tool an agent could ever be offered. */
const deps = new Proxy({} as ToolDependencies, { get: () => ({}) });

describe('agent and MCP tools', () => {
  const tools = buildTools(deps, { appUrl: 'https://app.example/' });

  it('never need an approval-only action', () => {
    expect(tools.length).toBeGreaterThan(10);
    for (const tool of tools) {
      expect({ tool: tool.name, approval: needsHumanApproval(tool.action) }).toEqual({
        tool: tool.name,
        approval: false,
      });
    }
  });

  it('only write through actions that change shipLua records', () => {
    for (const tool of tools.filter((t) => t.draft)) {
      expect(['read', 'write']).toContain(riskOf(tool.action));
    }
  });

  it('pass the agent gate an approval-only action would fail', () => {
    const agent = { type: 'agent', agentRunId: 'run-1', onBehalfOfUserId: 'alice' } as const;
    for (const tool of tools) {
      expect(authorize({ actor: agent, role: 'OWNER', action: tool.action }).allow).toBe(true);
    }
    expect(authorize({ actor: agent, role: 'OWNER', action: 'remote_config.publish' })).toEqual({
      allow: false,
      reason: 'actor_not_human',
    });
  });
});
