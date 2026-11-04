import type { StudioModuleId } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { describe, expect, it, vi } from 'vitest';
import type { AgentPrincipal } from './agent-tokens.service.js';
import { McpServer } from './mcp-server.js';
import { TOOL_MODULES, type McpModules } from './tool-modules.js';
import {
  buildTools,
  type McpAnalytics,
  type McpFindings,
  type McpInsights,
  type McpMarket,
  type McpProjects,
  type McpWork,
} from './tools.js';

const ORG_ID = '0190a000-0000-7000-8000-000000000001';
const PROJECT_ID = '0190a000-0000-7000-8000-000000000003';

const principal: AgentPrincipal = {
  tokenId: '0190a000-0000-7000-8000-000000000009',
  label: 'Claude Code',
  scope: 'DRAFT',
  ctx: {
    org: { id: ORG_ID, slug: 'boss', name: 'Boss Studio' },
    membership: { userId: '0190a000-0000-7000-8000-000000000002', role: 'OWNER' },
    games: null,
  } as unknown as MembershipContext,
};

/** Every method resolves to an empty list; the same mock each time it is read. */
function stub<T>(): T {
  const fns = new Map<PropertyKey, ReturnType<typeof vi.fn>>();
  return new Proxy(
    {},
    {
      get: (_target, key) => {
        if (key === 'then') return undefined;
        if (!fns.has(key))
          fns.set(
            key,
            vi.fn(() => Promise.resolve([])),
          );
        return fns.get(key);
      },
    },
  ) as unknown as T;
}

function server(off: StudioModuleId[]) {
  const work = stub<McpWork & { listEvents: ReturnType<typeof vi.fn> }>();
  const analytics = stub<McpAnalytics & { experiments: ReturnType<typeof vi.fn> }>();
  const modules: McpModules = { disabled: vi.fn(() => Promise.resolve(new Set(off))) };
  const mcp = new McpServer(work, stub<McpProjects>(), stub<McpFindings>(), {
    version: '0.1.0',
    appUrl: 'https://app.example/',
    analytics,
    modules,
  });
  return { mcp, work, analytics, modules };
}

const call = (name: string, args: Record<string, unknown>) => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name, arguments: args },
});

type CallBody = { result: { isError?: boolean; content: { text: string }[] } };

describe('tools of turned-off modules', () => {
  it('refuse with the module message and never reach the service', async () => {
    const { mcp, work, analytics, modules } = server(['liveops', 'experiments']);
    const events = (await mcp.handle(principal, call('list_events', {}))).body as CallBody;
    expect(events.result.isError).toBe(true);
    expect(events.result.content[0]?.text).toBe('This module is turned off for this studio.');
    expect(work.listEvents).not.toHaveBeenCalled();

    const tests = (await mcp.handle(principal, call('list_experiments', { projectId: PROJECT_ID })))
      .body as CallBody;
    expect(tests.result.isError).toBe(true);
    expect(analytics.experiments).not.toHaveBeenCalled();
    expect(modules.disabled).toHaveBeenCalledWith(ORG_ID);
  });

  it('work as before while the module is on, and leave core tools alone', async () => {
    const { mcp, work, analytics } = server(['market']);
    const events = (await mcp.handle(principal, call('list_events', {}))).body as CallBody;
    expect(events.result.isError).toBeUndefined();
    expect(work.listEvents).toHaveBeenCalledOnce();
    const tests = (await mcp.handle(principal, call('list_experiments', { projectId: PROJECT_ID })))
      .body as CallBody;
    expect(tests.result.isError).toBeUndefined();
    expect(analytics.experiments).toHaveBeenCalledOnce();
  });

  it('name only tools that exist', () => {
    const analytics = {
      ...stub<McpAnalytics>(),
      feedbackThemes: vi.fn(),
      sdkStatus: vi.fn(),
    } as unknown as McpAnalytics;
    const names = new Set(
      buildTools(
        {
          work: stub<McpWork>(),
          projects: stub<McpProjects>(),
          findings: stub<McpFindings>(),
          insights: stub<McpInsights>(),
          analytics,
          playbook: { check: vi.fn(), suggest: vi.fn() },
          market: stub<McpMarket>(),
        },
        { appUrl: 'https://app.example' },
      ).map((tool) => tool.name),
    );
    for (const name of Object.keys(TOOL_MODULES)) expect(names, name).toContain(name);
  });
});
