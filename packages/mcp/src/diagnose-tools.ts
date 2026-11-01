import {
  AppError,
  IdSchema,
  type ExperimentPlanDto,
  type PlaybookCheckDto,
} from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import {
  DIAGNOSE_KINDS,
  diagnose,
  experimentTemplate,
  playbookRef,
  type DiagnoseCheck,
  type DiagnoseKind,
  type Diagnosis,
} from '@luaflow/playbook';
import { z } from 'zod';
import type {
  McpAnalytics,
  McpInsights,
  McpMarket,
  McpPlaybook,
  McpProjects,
  McpWork,
  Tool,
} from './tools.js';

/**
 * diagnose_game: the analyst's first pass on a question about one game. It reads the question,
 * picks the analyses that answer it (the playbook check against bars, odd days, the last update,
 * similar public games), runs them, and returns the likely causes with the arithmetic and the
 * next steps that fit: an A/B test sized for this game's traffic, a remote config change, a
 * funnel, a code fix in Studio, or questions for the team. Read-only: every step it suggests is
 * done by another tool, and launches and live publishes stay with a person on the web.
 *
 * Every result carries the rules version, the inputs and what each analysis returned, so runs
 * can be kept and judged later.
 */

export const DiagnoseGameSchema = z
  .object({
    projectId: IdSchema,
    question: z.string().trim().min(3).max(500),
    /** Overrides reading the kind from the question. */
    focus: z.enum(DIAGNOSE_KINDS).optional(),
  })
  .strict();
type DiagnoseGameInput = z.infer<typeof DiagnoseGameSchema>;

export interface DiagnoseDeps {
  playbook: McpPlaybook;
  analytics?: McpAnalytics;
  insights?: McpInsights;
  market?: McpMarket;
  projects: McpProjects;
  work: McpWork;
}

const RELEASE_WINDOW_DAYS = 30;
const MAX_TESTS = 2;

type Ran<T> = { ran: true; ok: true; data: T } | { ran: true; ok: false; error: string } | null;

async function attempt<T>(run: () => Promise<T>): Promise<Ran<T>> {
  try {
    return { ran: true, ok: true, data: await run() };
  } catch (error) {
    // Safe messages only: AppError text is written for people, anything else stays generic.
    return {
      ran: true,
      ok: false,
      error: error instanceof AppError ? error.message : 'This check is unavailable right now.',
    };
  }
}

export type NextStep =
  | {
      kind: 'ab_test';
      title: string;
      because: string;
      change: string;
      remoteConfigKey: string;
      primaryMetric: string;
      guardrailMetrics: string[];
      plannedMde: number;
      estimatedDays: number | null;
      requiredPerVariant: number | null;
      sizing: string;
      playbookRef: string;
      note?: string;
      draftWith: 'propose_experiment';
      approval: string;
    }
  | {
      kind: 'remote_config';
      title: string;
      key: string;
      change: string;
      say: string;
      approval: string;
    }
  | { kind: 'funnel'; say: string; tools: string[] }
  | { kind: 'code_fix'; title: string; say: string; studioTools: string[]; approval: string }
  | { kind: 'setup'; say: string; tools: string[] }
  | { kind: 'ask'; questions: { id: string; question: string }[]; saveWith: string };

const FOLLOW_UP: Record<DiagnoseCheck, { tool: string; why: string }> = {
  anomalies: { tool: 'list_anomalies', why: 'Days that moved far from normal.' },
  release_impact: {
    tool: 'get_release_impact',
    why: 'Each metric the week before and after an update.',
  },
  market: {
    tool: 'compare_similar_games',
    why: 'Whether similar public games grew or fell at the same time (an outside cause such as a bigger competitor or a trend).',
  },
  breakdown: {
    tool: 'query_analytics',
    why: 'Who plays: split DailyActiveUsers or retention by platform and country (no ages exist). Compare this week with the one before to see a shift.',
  },
  funnel: {
    tool: 'get_funnel',
    why: 'Where in the first session players stop; plan_funnel_setup when no funnel exists yet.',
  },
  feedback: { tool: 'get_player_feedback', why: 'What players say, grouped into themes.' },
  studio_scripts: {
    tool: 'roblox_script_search',
    why: 'The scripts behind the cause (Studio MCP when connected, or the shipLua plugin).',
  },
  ad_readiness: {
    tool: 'get_ad_readiness',
    why: 'Where new players come from (Home recommendations, ads, search).',
  },
};

const HOW_TO_ANSWER = [
  'Narrate like an analyst: say in one line each what you checked, quote the math lines as given, then the likely cause and how sure you are (measured numbers versus general playbook guidance).',
  'If firstFix is set, say it first.',
  'Look at outside causes before blaming the game: an odd day, the last update, and whether similar public games moved too.',
  'Offer the next steps in order, one at a time, and wait for an OK before each: drafts are saved only after the person says yes, Studio edits are shown as a diff first, and A/B test launches and live config publishes are done by a person on the web.',
  'Run the follow-ups that would change the answer, not all of them.',
  'Never claim to know player ages; never suggest pressure on children to spend.',
].join(' ');

const day = (date: Date) => date.toISOString().slice(0, 10);
const total = (series: { points: { value: number | null }[] }) =>
  series.points.reduce((sum, point) => sum + (point.value ?? 0), 0);

/**
 * Who plays this week against last week, by platform and by country, from shipLua SDK players:
 * each group's share and how many points it moved. Roblox gives no ages, so there is no age split.
 */
async function audienceMix(
  ctx: MembershipContext,
  projectId: string,
  analytics: McpAnalytics,
  now: Date,
) {
  const to = new Date(now.getTime() - 86_400_000);
  const from = new Date(to.getTime() - 6 * 86_400_000);
  const out: Record<string, unknown> = {
    window: `${day(from)} to ${day(to)} against the 7 days before`,
  };
  for (const split of ['platform', 'country'] as const) {
    const result = await analytics.query(ctx, projectId, {
      metric: 'sdk.active_users',
      from: day(from),
      to: day(to),
      granularity: 'day',
      split,
      splitLimit: 5,
      filters: [],
      compare: 'previous_period',
      environment: 'LIVE',
    });
    if (result.meta.emptyReason) {
      out[split] = { empty: result.meta.emptyReason };
      continue;
    }
    const now7 = result.series.map((s) => ({ key: s.key, label: s.label, value: total(s) }));
    const before = new Map((result.compare ?? []).map((s) => [s.key, total(s)]));
    const sumNow = now7.reduce((sum, s) => sum + s.value, 0);
    const sumBefore = [...before.values()].reduce((sum, v) => sum + v, 0);
    const pct = (v: number, of: number) => (of > 0 ? Math.round((v / of) * 1000) / 10 : null);
    out[split] = now7.map((s) => {
      const share = pct(s.value, sumNow);
      const prior = pct(before.get(s.key) ?? 0, sumBefore);
      return {
        group: s.label,
        sharePct: share,
        sharePctBefore: prior,
        movedPoints:
          share !== null && prior !== null ? Math.round((share - prior) * 10) / 10 : null,
      };
    });
  }
  out.note =
    'Player-days summed per group (a player on 3 days counts 3 times). shipLua SDK players only; no age data exists.';
  return out;
}

function latestRelease(
  releases: Awaited<ReturnType<McpWork['listReleases']>>,
  projectId: string,
  now: Date,
) {
  const since = now.getTime() - RELEASE_WINDOW_DAYS * 86_400_000;
  return releases
    .filter(
      (r) =>
        r.projectId === projectId &&
        r.status === 'RELEASED' &&
        r.releasedAt !== null &&
        Date.parse(r.releasedAt) >= since,
    )
    .sort((a, b) => Date.parse(b.releasedAt ?? '') - Date.parse(a.releasedAt ?? ''))[0];
}

async function sizedTests(
  ctx: MembershipContext,
  projectId: string,
  diagnosis: Diagnosis,
  analytics: McpAnalytics | undefined,
): Promise<NextStep[]> {
  const steps: NextStep[] = [];
  for (const cause of diagnosis.causes) {
    if (steps.filter((s) => s.kind === 'ab_test').length >= MAX_TESTS) break;
    const template = experimentTemplate(cause.entry);
    if (!template) continue;
    let plan: ExperimentPlanDto | null = null;
    if (analytics) {
      const sized = await attempt(() =>
        analytics.planExperiment(ctx, projectId, {
          primaryMetric: template.primaryMetric,
          plannedMde: template.plannedMde,
          variants: 2,
          enrollmentPercent: 100,
        }),
      );
      if (sized?.ok) plan = sized.data;
    }
    steps.push({
      kind: 'ab_test',
      title: cause.title,
      because: cause.because,
      change: template.change,
      remoteConfigKey: template.key,
      primaryMetric: template.primaryMetric,
      guardrailMetrics: template.guardrailMetrics,
      plannedMde: template.plannedMde,
      estimatedDays: plan?.estimatedDays ?? null,
      requiredPerVariant: plan?.requiredPerVariant ?? null,
      sizing: plan?.summary ?? 'Could not size it: no shipLua SDK traffic yet.',
      playbookRef: playbookRef(cause.entry),
      ...(template.note ? { note: template.note } : {}),
      draftWith: 'propose_experiment',
      approval:
        'Saved as a draft only after the person says yes; a person accepts and launches it on the Experiments page.',
    });
    if (plan && plan.estimatedDays === null) {
      steps.push({
        kind: 'remote_config',
        title: cause.title,
        key: template.key,
        change: template.change,
        say: `The game has too few players for this test to finish in four weeks. Ship it to everyone behind the remote config key ${template.key} so it can be switched back in a minute, and compare the week before and after with get_release_impact.`,
        approval: 'A person publishes live configs on the web; shipLua never does.',
      });
    }
  }
  return steps;
}

function otherSteps(diagnosis: Diagnosis, check: PlaybookCheckDto): NextStep[] {
  const steps: NextStep[] = [];
  const kinds = new Set<DiagnoseKind>(diagnosis.kinds);
  if (check.stage === 'collect_data' || diagnosis.readings.length === 0) {
    steps.push({
      kind: 'setup',
      say: 'There are too few measured days to answer from numbers. Connect Roblox analytics and install the shipLua SDK first; meanwhile the answer rests on the checklist and the place itself.',
      tools: ['get_setup_guide'],
    });
  }
  const crash = diagnosis.readings.find((r) => r.metric === 'ClientCrashRate15m');
  if (kinds.has('stability') || crash?.verdict === 'below_bar') {
    steps.push({
      kind: 'code_fix',
      title: 'Find and fix what crashes or errors',
      say: 'Read the console output and the scripts it points to, find the error, and propose a small edit.',
      studioTools: [
        'roblox_get_console_output',
        'roblox_script_grep',
        'roblox_script_read',
        'roblox_multi_edit',
      ],
      approval: 'The person sees the edit as a diff and applies or skips it.',
    });
  }
  const untestable = diagnosis.causes.find((c) => !c.testable);
  if (untestable) {
    steps.push({
      kind: 'code_fix',
      title: untestable.title,
      say: `Not something to A/B test; look at how the place handles it (${untestable.ref}) and propose a change if it is missing.`,
      studioTools: ['roblox_script_search', 'roblox_script_read', 'roblox_multi_edit'],
      approval: 'The person sees the edit as a diff and applies or skips it.',
    });
  }
  if (
    diagnosis.checks.includes('funnel') &&
    (kinds.has('onboarding') ||
      kinds.has('retention') ||
      kinds.has('monetization') ||
      diagnosis.missing.length > 0)
  ) {
    steps.push({
      kind: 'funnel',
      say: 'Track the steps of the first session (join, core action, first reward, first purchase) so the next answer can say exactly where players stop.',
      tools: ['get_funnel', 'plan_funnel_setup', 'draft_funnel'],
    });
  }
  if (diagnosis.askTeam.length > 0) {
    steps.push({ kind: 'ask', questions: diagnosis.askTeam, saveWith: 'suggest_playbook_answers' });
  }
  return steps;
}

export function diagnoseTool(deps: DiagnoseDeps, now: () => Date = () => new Date()): Tool {
  return {
    name: 'diagnose_game',
    title: 'Diagnose a question about the game',
    description:
      'Start here for any "why" or "is it working" question about one game (players dropping or not coming back, a shop that does not sell, whether an update worked, who plays). It reads the question, picks and runs the analyses that answer it (the game’s numbers against their bars, odd days, the last update’s before/after, similar public games for outside causes such as a bigger competitor), and returns readings with the arithmetic, likely causes from the Roblox design playbook that fit this game, and next steps: an A/B test sized for this game’s traffic, a remote config change, a funnel, a code fix in Studio, or questions for the team. Read-only. Follow howToAnswer. Causes are playbook guidance, not proof; say so.',
    input: DiagnoseGameSchema,
    action: 'analytics.read',
    run: async (caller, args) => {
      const input = args as DiagnoseGameInput;
      const { ctx } = caller;
      const at = now();
      const check = await deps.playbook.check(ctx, input.projectId);
      const diagnosis = diagnose(check, input.question, input.focus ? [input.focus] : undefined);
      const wants = new Set(diagnosis.checks);

      const { analytics, insights, market: marketPort } = deps;
      const [anomalies, release, market, audience] = await Promise.all([
        wants.has('anomalies') && analytics
          ? attempt(async () => {
              const list = await analytics.anomalies(ctx, input.projectId);
              return list
                .filter((a) => a.status !== 'RESOLVED')
                .sort((a, b) => b.day.localeCompare(a.day))
                .slice(0, 5)
                .map((a) => ({
                  day: a.day,
                  metric: a.label,
                  value: a.value,
                  expected: a.expected,
                  change:
                    a.expected === 0
                      ? null
                      : Math.round(((a.value - a.expected) / a.expected) * 1000) / 10,
                  direction: a.direction,
                  impact: a.impact,
                }));
            })
          : null,
        wants.has('release_impact') && insights
          ? attempt(async () => {
              const last = latestRelease(await deps.work.listReleases(ctx), input.projectId, at);
              if (!last)
                return {
                  found: false as const,
                  reason: `No update marked released in the last ${RELEASE_WINDOW_DAYS} days.`,
                };
              return { found: true as const, impact: await insights.releaseImpact(ctx, last.id) };
            })
          : null,
        wants.has('market') && marketPort
          ? attempt(async () => {
              const project = (await deps.projects.list(ctx)).find((p) => p.id === input.projectId);
              if (!project?.robloxUniverseId)
                return { available: false, reason: 'Not linked to a Roblox universe yet.' };
              const similar = await marketPort.similar(project.robloxUniverseId);
              return similar === null
                ? { available: false, reason: 'shipLua Market does not track this game yet.' }
                : { available: true, similar };
            })
          : null,
        wants.has('breakdown') && analytics
          ? attempt(() => audienceMix(ctx, input.projectId, analytics, at))
          : null,
      ]);

      const ran = new Set<DiagnoseCheck>();
      if (anomalies) ran.add('anomalies');
      if (release) ran.add('release_impact');
      if (market) ran.add('market');
      if (audience) ran.add('breakdown');
      const nextSteps = [
        ...(await sizedTests(ctx, input.projectId, diagnosis, deps.analytics)),
        ...otherSteps(diagnosis, check),
      ];

      return {
        analysis: {
          rulesVersion: diagnosis.rulesVersion,
          ranAt: at.toISOString(),
          question: diagnosis.question,
          kinds: diagnosis.kinds,
          about: diagnosis.about,
          ran: [...ran],
        },
        game: {
          id: check.project.id,
          name: check.project.name,
          stage: check.stage,
          stageText: check.stageText,
          isMock: check.isMock,
        },
        firstFix: diagnosis.firstFix,
        readings: diagnosis.readings,
        missing: diagnosis.missing,
        causes: diagnosis.causes,
        evidence: { anomalies, lastUpdate: release, similarGames: market, audience },
        nextSteps,
        followUps: diagnosis.checks
          .filter((c) => !ran.has(c))
          .map((c) => ({ check: c, ...FOLLOW_UP[c] })),
        howToAnswer: check.isMock
          ? `${HOW_TO_ANSWER} These numbers are demo data; say so before anything else.`
          : HOW_TO_ANSWER,
        note: check.note,
      };
    },
  };
}
