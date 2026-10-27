import { AppError, type TaskDraftDto } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { describe, expect, it, vi } from 'vitest';
import type { AgentPrincipal } from './agent-tokens.service.js';
import { McpServer } from './mcp-server.js';
import type { McpFindings, McpProjects, McpWork } from './tools.js';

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

  it('serves the design playbook to any member, with links and citable refs', async () => {
    const { server } = setup();
    const res = await server.handle(
      principal('VIEWER', 'READ'),
      rpc(1, 'tools/call', { name: 'get_playbook', arguments: { query: 'soft pity' } }),
    );
    const result = (
      res.body as {
        result: {
          structuredContent: {
            entries: { ref: string; url: string; onlyFitsGamesWith: string | null }[];
          };
        };
      }
    ).result;
    expect(result.structuredContent.entries[0]).toMatchObject({
      ref: 'playbook:pity-systems',
      url: 'https://app.example/docs/playbook/rng#pity-systems',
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
});
