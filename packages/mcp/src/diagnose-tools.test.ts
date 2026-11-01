import type { PlaybookCheckDto } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { checkGame } from '@luaflow/playbook';
import { describe, expect, it, vi } from 'vitest';
import { diagnoseTool, type DiagnoseDeps } from './diagnose-tools.js';
import type { ToolCaller } from './tools.js';

const PROJECT_ID = '0190a000-0000-7000-8000-000000000003';
const RELEASE_ID = '0190a000-0000-7000-8000-000000000009';
const caller: ToolCaller = {
  ctx: {
    org: { id: '0190a000-0000-7000-8000-000000000001', slug: 'boss', name: 'Boss' },
    membership: { userId: '0190a000-0000-7000-8000-000000000002', role: 'DEVELOPER' },
    games: null,
  } as unknown as MembershipContext,
  source: 'shipLua CLI',
};
const NOW = new Date('2026-11-01T00:00:00Z');

function playbookCheck(d1: number, cvr?: number): PlaybookCheckDto {
  const metrics = [
    { metric: 'ForwardD1Retention' as const, recent: d1 },
    ...(cvr === undefined ? [] : [{ metric: 'PayingUsersCVR' as const, recent: cvr }]),
  ].map((m) => ({
    ...m,
    label: m.metric,
    unit: 'share' as const,
    better: 'higher' as const,
    days: 14,
    median: null,
  }));
  const check = checkGame({ metrics, answers: {} });
  return {
    ...check,
    measured: check.measured.map((m) => ({ ...m, ref: `metric:${PROJECT_ID}:${m.metric}` })),
    project: { id: PROJECT_ID, name: 'Obby' },
    availability: 'available',
    isMock: false,
    answers: {},
    suggestions: [],
    placeScannedAt: null,
    note: 'General guidance.',
  } as unknown as PlaybookCheckDto;
}

function deps(check: PlaybookCheckDto, estimatedDays: number | null = 12): DiagnoseDeps {
  return {
    playbook: { check: vi.fn().mockResolvedValue(check) },
    analytics: {
      query: vi.fn().mockResolvedValue({
        series: [
          { key: 'mobile', label: 'Mobile', points: [{ value: 60 }] },
          { key: 'pc', label: 'PC', points: [{ value: 40 }] },
        ],
        compare: [
          { key: 'mobile', label: 'Mobile', points: [{ value: 50 }] },
          { key: 'pc', label: 'PC', points: [{ value: 50 }] },
        ],
        meta: { emptyReason: null },
      }),
      anomalies: vi.fn().mockResolvedValue([
        {
          id: 'a',
          source: 'sdk',
          metric: 'dau',
          label: 'Daily players',
          day: '2026-10-29',
          value: 50,
          expected: 100,
          score: 4,
          direction: 'down',
          impact: 'bad',
          status: 'OPEN',
          detectedAt: '2026-10-30T00:00:00Z',
        },
      ]),
      planExperiment: vi.fn().mockResolvedValue({
        primaryMetric: 'd1_retention',
        plannedMde: 0.1,
        variants: 2,
        enrollmentPercent: 100,
        baseline: { mean: 0.12, users: 4000 },
        requiredPerVariant: estimatedDays === null ? null : 2500,
        reach28d: 4000,
        estimatedDays,
        summary: 'About 12 days at recent traffic.',
      }),
    } as unknown as DiagnoseDeps['analytics'],
    insights: {
      releaseImpact: vi.fn().mockResolvedValue({ release: { id: RELEASE_ID }, rows: [] }),
    } as unknown as DiagnoseDeps['insights'],
    market: { similar: vi.fn().mockResolvedValue({ peers: 4 }) },
    projects: { list: vi.fn().mockResolvedValue([{ id: PROJECT_ID, robloxUniverseId: '123' }]) },
    work: {
      listReleases: vi.fn().mockResolvedValue([
        {
          id: RELEASE_ID,
          projectId: PROJECT_ID,
          status: 'RELEASED',
          releasedAt: '2026-10-28T00:00:00Z',
        },
      ]),
    } as unknown as DiagnoseDeps['work'],
  };
}

const run = (d: DiagnoseDeps, question: string) =>
  diagnoseTool(d, () => NOW).run(caller, { projectId: PROJECT_ID, question });

describe('diagnose_game', () => {
  it('checks outside causes for a drop and keeps what each analysis returned', async () => {
    const d = deps(playbookCheck(0.12));
    const result = (await run(d, 'why did players drop this week?')) as {
      analysis: { kinds: string[]; ran: string[]; rulesVersion: number };
      evidence: {
        anomalies: { ok: boolean; data: { change: number }[] };
        lastUpdate: unknown;
        audience: { data: { platform: unknown[] } };
      };
      readings: { math: string }[];
      followUps: { tool: string }[];
    };
    expect(result.analysis.kinds).toContain('drop');
    expect(result.analysis.ran).toEqual(
      expect.arrayContaining(['anomalies', 'release_impact', 'market']),
    );
    expect(result.evidence.anomalies.data[0]?.change).toBe(-50);
    expect(d.insights?.releaseImpact).toHaveBeenCalledWith(caller.ctx, RELEASE_ID);
    expect(result.readings[0]?.math).toContain('12.0%');
    expect(result.evidence.audience.data.platform[0]).toEqual({
      group: 'Mobile',
      sharePct: 60,
      sharePctBefore: 50,
      movedPoints: 10,
    });
    expect(result.followUps.map((f) => f.tool)).toContain('get_player_feedback');
  });

  it('turns causes into a sized A/B test and never launches anything', async () => {
    const result = (await run(deps(playbookCheck(0.12)), "why don't players come back")) as {
      nextSteps: { kind: string; estimatedDays?: number; approval?: string }[];
    };
    const test = result.nextSteps.find((s) => s.kind === 'ab_test');
    expect(test?.estimatedDays).toBe(12);
    expect(test?.approval).toMatch(/launches it on the Experiments page/);
  });

  it('suggests a remote config change when a test would take too long', async () => {
    const result = (await run(deps(playbookCheck(0.12), null), 'why do players leave')) as {
      nextSteps: { kind: string; approval?: string }[];
    };
    const config = result.nextSteps.find((s) => s.kind === 'remote_config');
    expect(config?.approval).toMatch(/never does/);
  });

  it('says day 1 comes first when asked about the shop', async () => {
    const result = (await run(deps(playbookCheck(0.1, 0.001)), 'my shop does not sell')) as {
      firstFix: string | null;
    };
    expect(result.firstFix).toMatch(/^Day 1 comes first/);
  });

  it('reports a failed check instead of failing the whole answer', async () => {
    const d = deps(playbookCheck(0.12));
    vi.mocked(d.analytics!.anomalies).mockRejectedValue(new Error('db down: secret host'));
    const result = (await run(d, 'why did players drop')) as {
      evidence: { anomalies: { ok: boolean; error: string } };
    };
    expect(result.evidence.anomalies).toEqual({
      ran: true,
      ok: false,
      error: 'This check is unavailable right now.',
    });
  });
});
