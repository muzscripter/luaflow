import { RELEASES, type FunnelResultDto } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { describe, expect, it, vi } from 'vitest';
import { McpServer } from './mcp-server.js';
import { setupTools } from './setup-tools.js';
import type { McpAnalytics, McpFindings, McpWork, ToolCaller } from './tools.js';

const PROJECT_ID = '0190a000-0000-7000-8000-000000000003';
const caller: ToolCaller = {
  ctx: {
    org: { id: '0190a000-0000-7000-8000-000000000001', slug: 'boss', name: 'Boss' },
    membership: { userId: '0190a000-0000-7000-8000-000000000002', role: 'DEVELOPER' },
    games: null,
  } as unknown as MembershipContext,
  source: 'Claude Code',
};

const funnelResult = (users: number[]): FunnelResultDto => ({
  groups: [
    {
      key: 'all',
      label: 'All',
      steps: users.map((count) => ({
        label: 's',
        users: count,
        conversion: 0,
        dropOff: 0,
        medianSecondsFromPrevious: null,
      })),
    },
  ],
  meta: { isDemo: false, notes: [] },
});

function tool(tools: ReturnType<typeof setupTools>, name: string) {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no tool ${name}`);
  return found;
}

describe('setup tools', () => {
  it('check_update compares installed versions and asks before updating', async () => {
    const analytics = {
      sdkStatus: vi.fn(() => Promise.resolve({ sdkVersion: '0.1.0' })),
    } as unknown as McpAnalytics;
    const check = tool(setupTools(analytics, undefined, 'https://shiplua.com'), 'check_update');
    const args = check.input.parse({
      projectId: PROJECT_ID,
      installed: { plugin: '0.7.0', cli: RELEASES.cli },
    });
    const result = (await check.run(caller, args)) as {
      components: {
        name: string;
        installed: string | null;
        updateAvailable: boolean;
        howToUpdate: Record<string, unknown>;
      }[];
      ask: string | null;
    };
    expect(result.components.map((c) => [c.name, c.installed, c.updateAvailable])).toEqual([
      ['studio_plugin', '0.7.0', true],
      ['sdk', '0.1.0', true],
      ['cli', RELEASES.cli, false],
    ]);
    expect(result.components[0]?.howToUpdate.installLink).toBe(
      'https://shiplua.com/studio/ShipLua.rbxmx',
    );
    expect(result.ask).toContain(`shipLua plugin v${RELEASES.studioPlugin} is out`);
    expect(result.ask).toContain('restart Studio');
    expect(result.ask).toContain('shiplua update');

    const current = (await check.run(
      caller,
      check.input.parse({
        installed: { plugin: RELEASES.studioPlugin, sdk: RELEASES.sdk, cli: RELEASES.cli },
      }),
    )) as { ask: string | null };
    expect(current.ask).toBeNull();
  });

  it('plan_funnel_setup returns the plan, the approved edits and one question', async () => {
    const plan = tool(setupTools(undefined, undefined, 'https://shiplua.com'), 'plan_funnel_setup');
    const args = plan.input.parse({
      projectId: PROJECT_ID,
      scripts: [
        {
          path: 'ServerScriptService.Mine',
          className: 'Script',
          source: 'remotes.MineRock.OnServerEvent:Connect(function(player)\n\tmine(player)\nend)',
        },
      ],
      choices: [{ key: 'd1_return', enabled: false }],
    });
    const result = (await plan.run(caller, args)) as {
      plan: { sdk: { state: string } };
      edits: { scriptPath: string }[];
      nextQuestion: string;
    };
    expect(result.plan.sdk.state).toBe('missing');
    expect(result.nextQuestion).toContain('Install it first?');
    expect(result.edits.map((edit) => edit.scriptPath)).toEqual([
      'ServerScriptService.shipLuaJoinStep',
      'ServerScriptService.Mine',
      'ServerScriptService.Mine',
    ]);
    expect(() => plan.input.parse({ projectId: PROJECT_ID, scripts: [], extra: true })).toThrow();
  });

  it('status says waiting until the first step has players', async () => {
    const funnel = vi
      .fn()
      .mockResolvedValueOnce(funnelResult([0, 0, 0, 0, 0]))
      .mockResolvedValueOnce(funnelResult([4, 2, 0, 0, 0]));
    const analytics = { funnel } as unknown as McpAnalytics;
    const status = tool(setupTools(analytics, undefined, 'https://x'), 'get_funnel_setup_status');
    const args = status.input.parse({ projectId: PROJECT_ID });
    expect(await status.run(caller, args)).toMatchObject({ state: 'waiting' });
    expect(await status.run(caller, args)).toMatchObject({ state: 'partial' });
  });

  it('save_setup_funnel needs a drafting token and saves the approved steps in order', async () => {
    const save = vi.fn(() => Promise.resolve({ id: 'f1', created: true }));
    const server = new McpServer(
      {} as McpWork,
      { list: vi.fn(() => Promise.resolve([])) },
      {} as McpFindings,
      { version: '0', appUrl: 'https://shiplua.com', saveSetupFunnel: save },
    );
    const list = async (scope: 'READ' | 'DRAFT') => {
      const res = await server.handle(
        { tokenId: 't', label: 'Codex', scope, ctx: caller.ctx },
        { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      );
      return (res.body as { result: { tools: { name: string }[] } }).result.tools.map(
        (t) => t.name,
      );
    };
    expect(await list('READ')).toEqual(
      expect.arrayContaining(['check_update', 'plan_funnel_setup']),
    );
    expect(await list('READ')).not.toContain('save_setup_funnel');
    expect(await list('DRAFT')).toContain('save_setup_funnel');

    const res = await server.handle(
      { tokenId: 't', label: 'Codex', scope: 'DRAFT', ctx: caller.ctx },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'save_setup_funnel',
          arguments: { projectId: PROJECT_ID, steps: [{ key: 'first_purchase' }, { key: 'join' }] },
        },
      },
    );
    const out = (res.body as { result: { structuredContent: { dashboardUrl: string } } }).result
      .structuredContent;
    expect(out.dashboardUrl).toBe(`https://shiplua.com/app/boss/experiences/${PROJECT_ID}/funnels`);
    expect(save).toHaveBeenCalledWith(
      caller.ctx,
      PROJECT_ID,
      'New player journey',
      expect.objectContaining({
        steps: [
          expect.objectContaining({ name: 'Journey:Join' }),
          expect.objectContaining({ name: 'Journey:FirstPurchase' }),
        ],
      }),
    );
  });
});
