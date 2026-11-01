import { AppError, type TaskDraftDto } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { describe, expect, it, vi } from 'vitest';
import type { AgentPrincipal } from './agent-tokens.service.js';
import { McpServer } from './mcp-server.js';
import type { McpAnalytics, McpFindings, McpProjects, McpWork } from './tools.js';

const ORG_ID = '0190a000-0000-7000-8000-000000000001';
const USER_ID = '0190a000-0000-7000-8000-000000000002';
const PROJECT_ID = '0190a000-0000-7000-8000-000000000003';

function principal(role: string, scope: 'READ' | 'DRAFT'): AgentPrincipal {
  return {
    tokenId: '0190a000-0000-7000-8000-000000000009',
    label: 'Claude Code on my laptop',
    scope,
    ctx: {
      org: { id: ORG_ID, slug: 'boss', name: 'Boss Studio' },
      membership: { userId: USER_ID, role },
      games: null,
    } as unknown as MembershipContext,
  };
}

function setup() {
  const work = {
    commandCenter: vi.fn(() => Promise.resolve({ attention: [] })),
    listTasks: vi.fn(() => Promise.resolve([{ id: 'a', number: 7, title: 'Fix lag' }])),
    getTaskByNumber: vi.fn((_ctx: MembershipContext, number: number) =>
      number === 404
        ? Promise.reject(new AppError('not_found', 'Task not found.'))
        : Promise.resolve({ id: 'a', number, title: 'Fix lag' }),
    ),
    listReleases: vi.fn(() => Promise.resolve([])),
    getRelease: vi.fn(() => Promise.resolve({})),
    createDraft: vi.fn(() =>
      Promise.resolve({ id: 'd', title: 'Draft' } as unknown as TaskDraftDto),
    ),
  } as unknown as McpWork & Record<string, ReturnType<typeof vi.fn>>;
  const projects: McpProjects = { list: vi.fn(() => Promise.resolve([])) };
  const findings = { listFindings: vi.fn(() => Promise.resolve([])) } as unknown as McpFindings & {
    listFindings: ReturnType<typeof vi.fn>;
  };
  const server = new McpServer(work, projects, findings, {
    version: '0.1.0',
    appUrl: 'https://app.example/',
  });
  return { server, work, findings };
}

const rpc = (id: number, method: string, params?: unknown) => ({
  jsonrpc: '2.0',
  id,
  method,
  ...(params === undefined ? {} : { params }),
});

describe('McpServer', () => {
  it('negotiates the protocol version and names the studio', async () => {
    const { server } = setup();
    const res = await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(1, 'initialize', { protocolVersion: '2025-03-26', capabilities: {} }),
    );
    expect(res.status).toBe(200);
    const result = (res.body as { result: Record<string, unknown> }).result;
    expect(result.protocolVersion).toBe('2025-03-26');
    expect(result.serverInfo).toMatchObject({ name: 'shiplua' });
    expect(result.instructions).toContain('Boss Studio');

    const unknown = await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(2, 'initialize', { protocolVersion: '1999-01-01' }),
    );
    expect((unknown.body as { result: { protocolVersion: string } }).result.protocolVersion).toBe(
      '2025-06-18',
    );
  });

  it('answers notifications with 202 and no body', async () => {
    const { server } = setup();
    const res = await server.handle(principal('DEVELOPER', 'READ'), {
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    expect(res).toEqual({ status: 202 });
  });

  it('rejects batches and non JSON-RPC bodies', async () => {
    const { server } = setup();
    expect((await server.handle(principal('DEVELOPER', 'READ'), [rpc(1, 'ping')])).status).toBe(
      400,
    );
    expect((await server.handle(principal('DEVELOPER', 'READ'), { hello: 1 })).status).toBe(400);
  });

  it('lists draft_task only for a drafting token whose owner can write tasks', async () => {
    const { server } = setup();
    const names = async (p: AgentPrincipal) => {
      const res = await server.handle(p, rpc(1, 'tools/list'));
      return (res.body as { result: { tools: { name: string }[] } }).result.tools.map(
        (t) => t.name,
      );
    };
    expect(await names(principal('DEVELOPER', 'READ'))).not.toContain('draft_task');
    expect(await names(principal('VIEWER', 'DRAFT'))).not.toContain('draft_task');
    expect(await names(principal('DEVELOPER', 'DRAFT'))).toContain('draft_task');
    expect(await names(principal('DEVELOPER', 'READ'))).toEqual(
      expect.arrayContaining(['get_briefing', 'list_tasks', 'get_task', 'list_findings']),
    );
  });

  it('refuses to call draft_task without the scope, even if the name is known', async () => {
    const { server, work } = setup();
    const res = await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(1, 'tools/call', { name: 'draft_task', arguments: { title: 'x' } }),
    );
    expect((res.body as { error: { code: number } }).error.code).toBe(-32602);
    expect(work.createDraft).not.toHaveBeenCalled();
  });

  it('drafts with the token label as the source', async () => {
    const { server, work } = setup();
    const res = await server.handle(
      principal('DEVELOPER', 'DRAFT'),
      rpc(1, 'tools/call', { name: 'draft_task', arguments: { title: 'Cap remote calls' } }),
    );
    expect((res.body as { result: { isError?: boolean } }).result.isError).toBeUndefined();
    expect(work.createDraft).toHaveBeenCalledWith(
      expect.anything(),
      { title: 'Cap remote calls' },
      { source: 'Claude Code on my laptop', tokenId: expect.any(String), agentRunId: null },
    );
  });

  it('turns list_tasks arguments into the API query and adds links', async () => {
    const { server, work } = setup();
    const res = await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(1, 'tools/call', {
        name: 'list_tasks',
        arguments: { status: ['TODO', 'IN_PROGRESS'], assignee: 'me' },
      }),
    );
    expect(work.listTasks).toHaveBeenCalledWith(expect.anything(), {
      status: ['TODO', 'IN_PROGRESS'],
      assignee: 'me',
    });
    const result = (res.body as { result: { structuredContent: { items: { url: string }[] } } })
      .result;
    expect(result.structuredContent.items[0]?.url).toBe(
      'https://app.example/app/boss/tasks?task=7',
    );
  });

  it('serves the design playbook to any member, with citable refs', async () => {
    const { server } = setup();
    const res = await server.handle(
      principal('VIEWER', 'READ'),
      rpc(1, 'tools/call', { name: 'get_playbook', arguments: { query: 'soft pity' } }),
    );
    const result = (
      res.body as {
        result: {
          structuredContent: {
            entries: { ref: string; onlyFitsGamesWith: string | null }[];
          };
        };
      }
    ).result;
    expect(result.structuredContent.entries[0]).toMatchObject({
      ref: 'playbook:pity-systems',
      onlyFitsGamesWith: 'random-items',
    });
    const list = await server.handle(principal('VIEWER', 'READ'), rpc(2, 'tools/list'));
    const names = (list.body as { result: { tools: { name: string }[] } }).result.tools.map(
      (tool) => tool.name,
    );
    expect(names).toContain('get_playbook');
    // The per-game check needs analytics wiring this server was not given.
    expect(names).not.toContain('get_playbook_check');
  });

  it('searches the Roblox knowledge base with sources', async () => {
    const { server } = setup();
    const res = await server.handle(
      principal('VIEWER', 'READ'),
      rpc(1, 'tools/call', {
        name: 'search_knowledge',
        arguments: { query: 'why did players drop', limit: 3 },
      }),
    );
    const result = (
      res.body as {
        result: {
          structuredContent: {
            entries: { ref: string; domain: string; sources: string[] }[];
          };
        };
      }
    ).result;
    const entries = result.structuredContent.entries;
    expect(entries).toHaveLength(3);
    expect(entries.some((entry) => entry.domain === 'diagnosis')).toBe(true);
    for (const entry of entries) {
      expect(entry.ref).toMatch(/^knowledge:/);
      expect(entry.sources[0]).toMatch(/^https:\/\//);
    }
    const bad = await server.handle(
      principal('VIEWER', 'READ'),
      rpc(2, 'tools/call', { name: 'search_knowledge', arguments: { domain: 'nope' } }),
    );
    expect((bad.body as { result: { isError?: boolean } }).result.isError).toBe(true);
  });

  it('reports bad arguments and service errors as tool errors', async () => {
    const { server } = setup();
    const bad = await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(1, 'tools/call', { name: 'get_task', arguments: { number: 'seven' } }),
    );
    expect((bad.body as { result: { isError: boolean } }).result.isError).toBe(true);

    const missing = await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(2, 'tools/call', { name: 'get_task', arguments: { number: 404 } }),
    );
    const result = (missing.body as { result: { isError: boolean; content: { text: string }[] } })
      .result;
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toBe('Task not found.');
  });

  it('defaults list_findings to active findings', async () => {
    const { server, findings } = setup();
    await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(1, 'tools/call', { name: 'list_findings', arguments: { projectId: PROJECT_ID } }),
    );
    expect(findings.listFindings).toHaveBeenCalledWith(expect.anything(), PROJECT_ID, {
      status: 'active',
    });
  });

  it('returns method-not-found for unknown methods', async () => {
    const { server } = setup();
    const res = await server.handle(principal('DEVELOPER', 'READ'), rpc(1, 'resources/list'));
    expect((res.body as { error: { code: number } }).error.code).toBe(-32601);
  });

  it('offers workflow prompts that pair Roblox Studio MCP with shipLua tools', async () => {
    const { server } = setup();
    const list = await server.handle(principal('DEVELOPER', 'READ'), rpc(1, 'prompts/list'));
    const prompts = (list.body as { result: { prompts: { name: string }[] } }).result.prompts;
    expect(prompts.map((prompt) => prompt.name)).toEqual([
      'set_up_game',
      'set_up_funnels',
      'instrument_funnel',
      'plan_next_update',
      'investigate',
      'improve_game',
      'fix_from_feedback',
    ]);
    const got = await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(2, 'prompts/get', {
        name: 'plan_next_update',
        arguments: { projectId: PROJECT_ID, focus: 'Halloween' },
      }),
    );
    const text = (got.body as { result: { messages: { content: { text: string } }[] } }).result
      .messages[0]!.content.text;
    expect(text).toContain(PROJECT_ID);
    expect(text).toContain('Halloween');
    expect(text).toContain('draft_update_plan');
    expect(text).toContain('Studio MCP');

    const bad = await server.handle(
      principal('DEVELOPER', 'READ'),
      rpc(3, 'prompts/get', { name: 'plan_next_update', arguments: { projectId: 'x; drop' } }),
    );
    expect((bad.body as { error: { message: string } }).error.message).toMatch(/projectId/);
  });

  it('drafts a funnel without reading analytics', async () => {
    const { work, findings } = setup();
    const projects = { list: vi.fn(() => Promise.resolve([])) } as unknown as McpProjects;
    const server = new McpServer(work, projects, findings, {
      version: '0.1.0',
      appUrl: 'https://app.example/',
      analytics: {} as McpAnalytics,
    });
    const res = await server.handle(
      principal('VIEWER', 'READ'),
      rpc(1, 'tools/call', {
        name: 'draft_funnel',
        arguments: {
          projectId: PROJECT_ID,
          description: 'Players start the tutorial then finish the tutorial',
        },
      }),
    );
    const draft = (res.body as { result: { structuredContent: { luau: string; source: string } } })
      .result.structuredContent;
    expect(draft.source).toBe('rules');
    expect(draft.luau).toContain('ShipLua:TrackFunnelStep');
  });

  it('only lists draft_update_plan for drafting tokens and checks its go-live details', async () => {
    const { server, work } = setup();
    (work as unknown as Record<string, unknown>).draftReleasePlan = vi.fn(() =>
      Promise.resolve({ id: 'd', title: 'Update 3' }),
    );
    const names = async (scope: 'READ' | 'DRAFT') => {
      const res = await server.handle(principal('DEVELOPER', scope), rpc(1, 'tools/list'));
      return (res.body as { result: { tools: { name: string }[] } }).result.tools.map(
        (tool) => tool.name,
      );
    };
    expect(await names('READ')).not.toContain('draft_update_plan');
    expect(await names('DRAFT')).toContain('draft_update_plan');

    const missing = await server.handle(
      principal('DEVELOPER', 'DRAFT'),
      rpc(2, 'tools/call', {
        name: 'draft_update_plan',
        arguments: { name: 'Update 3', projectId: PROJECT_ID, tasks: [] },
      }),
    );
    expect((missing.body as { result: { isError: boolean } }).result.isError).toBe(true);

    const ok = await server.handle(
      principal('DEVELOPER', 'DRAFT'),
      rpc(3, 'tools/call', {
        name: 'draft_update_plan',
        arguments: {
          name: 'Update 3',
          projectId: PROJECT_ID,
          tasks: [{ title: 'Add a sprint toggle', category: 'SETTINGS', size: 'SMALL' }],
          update: {
            releaseAt: '2026-10-31T14:00:00-04:00',
            timingReason: 'Two hours before the Saturday peak.',
            codes: [{ code: 'SPOOKY3', reward: '500 coins' }],
            preUpdateEvent: {
              name: 'Countdown',
              startsAt: '2026-10-29T14:00:00-04:00',
              endsAt: '2026-10-31T14:00:00-04:00',
            },
          },
        },
      }),
    );
    expect((ok.body as { result: { isError?: boolean } }).result.isError).toBeUndefined();
    expect(work.draftReleasePlan).toHaveBeenCalledTimes(1);
  });
});
