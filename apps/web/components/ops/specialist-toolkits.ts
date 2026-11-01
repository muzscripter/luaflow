import type { AgentReadTool, AgentRunStepDto } from '@luaflow/contracts';
import { AGENT_READ_TOOLS } from '@luaflow/contracts';
import {
  Activity,
  FlaskConical,
  LineChart,
  PartyPopper,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/**
 * Brain is one orchestrator that calls deterministic specialist toolkits — not separate unconstrained
 * agents inventing APIs. Toolkit membership is closed; unknown tools stay under `orchestrator`.
 */

export type SpecialistId =
  'orchestrator' | 'retention' | 'monetization' | 'liveops' | 'growth' | 'experiments' | 'realtime';

export type SpecialistStatus = 'pending' | 'running' | 'complete' | 'error' | 'denied';

export interface SpecialistToolkit {
  id: SpecialistId;
  label: string;
  pitch: string;
  icon: LucideIcon;
  /** Read tools this specialist owns. Overlaps are OK; first match wins for classification. */
  tools: readonly AgentReadTool[];
  /** Starter question when the member picks this lane in Chat. */
  starter: string;
}

export const SPECIALIST_TOOLKITS: readonly SpecialistToolkit[] = [
  {
    id: 'retention',
    label: 'Retention',
    pitch: 'Who comes back, cohorts, and playbook fit.',
    icon: LineChart,
    tools: [
      'get_retention',
      'get_game_metrics',
      'get_period_summary',
      'get_playbook_check',
      'search_knowledge',
    ],
    starter: 'How is retention looking, and what should we fix first?',
  },
  {
    id: 'monetization',
    label: 'Monetization',
    pitch: 'Revenue, conversion, pricing and ad readiness.',
    icon: Wallet,
    tools: [
      'get_game_metrics',
      'query_analytics',
      'get_playbook',
      'get_ad_readiness',
      'get_period_summary',
    ],
    starter: 'Where is revenue and payer conversion vs last period?',
  },
  {
    id: 'liveops',
    label: 'LiveOps',
    pitch: 'Events, releases and when players are on.',
    icon: PartyPopper,
    tools: ['list_events', 'get_event', 'get_update_timing', 'list_releases', 'get_release'],
    starter: 'What LiveOps or update work needs a person this week?',
  },
  {
    id: 'growth',
    label: 'Growth',
    pitch: 'Acquisition signals, similar games and feedback themes.',
    icon: TrendingUp,
    tools: [
      'get_ad_readiness',
      'compare_similar_games',
      'get_player_feedback',
      'get_funnel',
      'search_knowledge',
    ],
    starter: 'What should we do about growth and new-player acquisition?',
  },
  {
    id: 'experiments',
    label: 'Experiments',
    pitch: 'A/B tests, sizing and playbook-backed ideas.',
    icon: FlaskConical,
    tools: [
      'list_experiments',
      'get_experiment_results',
      'plan_experiment',
      'get_experiment_ideas',
    ],
    starter: 'Which experiment should we run next, and how long will it take?',
  },
  {
    id: 'realtime',
    label: 'Realtime',
    pitch: 'SDK health, anomalies and live analytics queries.',
    icon: Activity,
    tools: ['get_sdk_status', 'list_anomalies', 'query_analytics', 'show_chart'],
    starter: 'Is anything odd in the live numbers or SDK stream right now?',
  },
] as const;

/** Studio-level reads that belong to the orchestrator, not a domain specialist. */
export const ORCHESTRATOR_TOOLS: readonly AgentReadTool[] = [
  'get_studio',
  'get_project_context',
  'get_briefing',
  'list_tasks',
  'get_task',
  'list_docs',
  'get_doc',
  'list_experiences',
  'list_findings',
  'get_setup_help',
  'get_release_impact',
  'draft_funnel',
];

const TOOL_OWNER = new Map<string, SpecialistId>();
for (const toolkit of SPECIALIST_TOOLKITS) {
  for (const tool of toolkit.tools) {
    if (!TOOL_OWNER.has(tool)) TOOL_OWNER.set(tool, toolkit.id);
  }
}
for (const tool of ORCHESTRATOR_TOOLS) {
  if (!TOOL_OWNER.has(tool)) TOOL_OWNER.set(tool, 'orchestrator');
}

export function specialistForTool(toolName: string | null | undefined): SpecialistId {
  if (!toolName) return 'orchestrator';
  return TOOL_OWNER.get(toolName) ?? 'orchestrator';
}

export function toolsForSpecialist(id: SpecialistId): readonly AgentReadTool[] {
  if (id === 'orchestrator') return ORCHESTRATOR_TOOLS;
  return SPECIALIST_TOOLKITS.find((t) => t.id === id)?.tools ?? [];
}

export interface SpecialistProgress {
  id: SpecialistId;
  label: string;
  status: SpecialistStatus;
  /** Tools this specialist touched in the run (recorded names only). */
  toolsUsed: string[];
}

/**
 * Map recorded run steps onto specialist lanes. Status comes only from real steps — never invents
 * progress percentages.
 */
export function specialistProgressFromSteps(
  steps: readonly AgentRunStepDto[],
  live: boolean,
): SpecialistProgress[] {
  const lanes: SpecialistProgress[] = [
    { id: 'orchestrator', label: 'Orchestrator', status: 'pending', toolsUsed: [] },
    ...SPECIALIST_TOOLKITS.map((t): SpecialistProgress => ({
      id: t.id,
      label: t.label,
      status: 'pending',
      toolsUsed: [],
    })),
  ];
  const byId = new Map(lanes.map((l) => [l.id, l]));

  for (const step of steps) {
    if (step.kind === 'MODEL') continue;
    const id = specialistForTool(step.toolName);
    const lane = byId.get(id);
    if (!lane) continue;
    if (step.toolName && !lane.toolsUsed.includes(step.toolName)) {
      lane.toolsUsed.push(step.toolName);
    }
    const running = live && step.durationMs === null;
    if (step.decision === 'DENIED') {
      lane.status = 'denied';
    } else if (step.isError) {
      lane.status = 'error';
    } else if (running) {
      lane.status = 'running';
    } else if (lane.status !== 'error' && lane.status !== 'denied') {
      lane.status = 'complete';
    }
  }

  // While live with no tool steps yet, the orchestrator is deciding.
  if (live && (steps.length === 0 || steps.every((s) => s.kind === 'MODEL'))) {
    const orch = byId.get('orchestrator');
    if (orch && orch.status === 'pending') orch.status = 'running';
  }

  return lanes;
}

/** Read tools grouped for the agent creator — each catalog tool appears in exactly one group. */
export function groupedReadTools(): {
  id: SpecialistId;
  label: string;
  pitch: string;
  tools: { name: AgentReadTool; label: string; detail: string }[];
}[] {
  const catalog = new Map(AGENT_READ_TOOLS.map((t) => [t.name, t]));
  const claimed = new Set<AgentReadTool>();
  const groups = SPECIALIST_TOOLKITS.map((toolkit) => {
    const tools = toolkit.tools
      .filter((name) => !claimed.has(name))
      .map((name) => {
        claimed.add(name);
        return catalog.get(name);
      })
      .filter((t): t is (typeof AGENT_READ_TOOLS)[number] => Boolean(t))
      .map((t) => ({ name: t.name, label: t.label, detail: t.detail }));
    return { id: toolkit.id, label: toolkit.label, pitch: toolkit.pitch, tools };
  });
  const orchestrator = AGENT_READ_TOOLS.filter((t) => !claimed.has(t.name)).map((t) => ({
    name: t.name,
    label: t.label,
    detail: t.detail,
  }));
  return [
    {
      id: 'orchestrator',
      label: 'Orchestrator',
      pitch: 'Studio briefing, tasks, docs and setup — shared across specialists.',
      tools: orchestrator,
    },
    ...groups,
  ];
}
