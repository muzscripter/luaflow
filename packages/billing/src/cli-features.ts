import type { CliFeatureDto, CliFeaturesDto } from '@luaflow/contracts';
import type { BillingPlan } from '@luaflow/db';
import { roleCan, type Action, type OrgRole } from '@luaflow/policy';
import type { Allowance } from './account-limits.js';
import { PLAN_RANK, PLANS, planById, type PlanDefinition } from './catalog.js';

/**
 * The whole dashboard as `shiplua chat` sees it: every feature, whether this member can use it
 * now, what locks it (a higher plan, two-step sign-in, their role, or a person approving it on
 * the web) and what the CLI agent may do with it. Built from the same plan limits, roles and
 * two-step gate the server enforces; it decides nothing itself, so a stale list can only
 * mislead the menu, never open a route.
 */

type Ai = CliFeatureDto['ai'];

interface FeatureDef {
  key: string;
  area: string;
  label: string;
  path: string;
  /** The policy action the dashboard checks for it. */
  action: Action;
  ai: Ai;
  /** Plans that include it; missing means every plan. */
  plan?: (plan: PlanDefinition) => boolean;
  /** A person approves it on the web before it changes anything live. */
  approval?: string;
}

const FEATURES: readonly FeatureDef[] = [
  {
    key: 'analytics',
    area: 'Analytics',
    label: 'Dashboards, retention and Explore',
    path: 'analytics',
    action: 'analytics.read',
    ai: 'does',
  },
  {
    key: 'funnels',
    area: 'Analytics',
    label: 'Funnels',
    path: 'analytics',
    action: 'analytics.save',
    ai: 'does',
  },
  {
    key: 'segments',
    area: 'Analytics',
    label: 'Segments',
    path: 'analytics',
    action: 'segment.manage',
    ai: 'drafts',
  },
  {
    key: 'sdk_keys',
    area: 'Analytics',
    label: 'SDK ingest keys',
    path: 'integrations',
    action: 'analytics.sdk.manage',
    ai: 'never',
  },
  {
    key: 'experiments_draft',
    area: 'Experiments',
    label: 'Draft A/B tests',
    path: 'experiences',
    action: 'experiment.manage',
    ai: 'drafts',
  },
  {
    key: 'experiments_launch',
    area: 'Experiments',
    label: 'Launch or stop A/B tests',
    path: 'experiences',
    action: 'experiment.launch',
    ai: 'never',
    approval: 'A person launches it from the experiment page.',
  },
  {
    key: 'remote_configs',
    area: 'Experiments',
    label: 'Publish live configs',
    path: 'experiences',
    action: 'remote_config.publish',
    ai: 'never',
    approval: 'A person publishes it from the config page.',
  },
  {
    key: 'liveops',
    area: 'LiveOps',
    label: 'LiveOps events',
    path: 'liveops',
    action: 'liveops.manage',
    ai: 'drafts',
    approval: 'Event plans wait in your Inbox.',
  },
  {
    key: 'updates',
    area: 'Updates',
    label: 'Update plans and releases',
    path: 'updates',
    action: 'release.manage',
    ai: 'drafts',
  },
  { key: 'tasks', area: 'Work', label: 'Tasks', path: 'tasks', action: 'task.write', ai: 'drafts' },
  {
    key: 'studio_edits',
    area: 'Studio',
    label: 'Studio edits (diff, then apply or skip)',
    path: 'download',
    action: 'studio.connect',
    ai: 'does',
  },
  {
    key: 'code_review',
    area: 'Studio',
    label: 'Code reviews',
    path: 'audits',
    action: 'audit.run',
    ai: 'does',
  },
  {
    key: 'ai_review',
    area: 'Studio',
    label: 'AI code review',
    path: 'audits',
    action: 'audit.ai_review',
    ai: 'does',
  },
  {
    key: 'feedback',
    area: 'Players',
    label: 'Player feedback',
    path: 'inbox',
    action: 'feedback.read',
    ai: 'does',
  },
  {
    key: 'market',
    area: 'Market',
    label: 'Market opportunities',
    path: 'market',
    action: 'market.watch',
    ai: 'does',
  },
  {
    key: 'market_filters',
    area: 'Market',
    label: 'Advanced Market filters',
    path: 'market',
    action: 'market.watch',
    ai: 'does',
    plan: (plan) => plan.limits.marketFinderAdvanced,
  },
  {
    key: 'market_intel',
    area: 'Market',
    label: 'Full Market intelligence',
    path: 'market',
    action: 'market.watch',
    ai: 'does',
    plan: (plan) => plan.limits.marketIntelFull,
  },
  {
    key: 'scheduled_agents',
    area: 'Agents',
    label: 'Scheduled agents',
    path: 'scheduled',
    action: 'agent.manage',
    ai: 'never',
    plan: (plan) => plan.extras.scheduledAgents,
  },
  {
    key: 'agents',
    area: 'Agents',
    label: 'Agents and runs',
    path: 'agents',
    action: 'agent.run.create',
    ai: 'does',
  },
  {
    key: 'billing',
    area: 'Studio settings',
    label: 'Billing and plan',
    path: 'billing',
    action: 'billing.manage',
    ai: 'never',
  },
  {
    key: 'members',
    area: 'Studio settings',
    label: 'Members and roles',
    path: 'team',
    action: 'member.invite',
    ai: 'never',
  },
  {
    key: 'connections',
    area: 'Studio settings',
    label: 'Roblox connections',
    path: 'integrations',
    action: 'connection.create',
    ai: 'never',
  },
];

const PRIVILEGED = new Set(['OWNER', 'ADMIN']);

/** The smallest plan that includes it. */
function lowestPlan(has: (plan: PlanDefinition) => boolean): PlanDefinition | null {
  return [...PLANS].sort((a, b) => PLAN_RANK[a.id] - PLAN_RANK[b.id]).find(has) ?? null;
}

const ROLE_NAMES: Record<string, string> = {
  OWNER: 'owner',
  ADMIN: 'admin',
  PROJECT_MANAGER: 'project manager',
  DEVELOPER: 'developer',
  ANALYST: 'analyst',
  VIEWER: 'viewer',
};

export interface CliFeaturesInput {
  plan: BillingPlan;
  role: OrgRole;
  twoStep: { enabled: boolean; required: boolean };
  credits: { available: number; spentThisPeriod: number; hardCap: number | null } | null;
  games: Allowance | null;
}

export function buildCliFeatures(input: CliFeaturesInput): CliFeaturesDto {
  const plan = planById(input.plan);
  // The server's two-step gate: owners and admins without it are refused every studio action.
  const twoStepBlocked =
    input.twoStep.required && PRIVILEGED.has(input.role) && !input.twoStep.enabled;
  const features: CliFeatureDto[] = FEATURES.map((def) => {
    const locks: CliFeatureDto['locks'] = [];
    if (def.plan && !def.plan(plan)) {
      const unlocks = lowestPlan(def.plan);
      locks.push({
        kind: 'plan',
        text: unlocks ? `Needs the ${unlocks.name} plan or higher.` : 'Not on any plan yet.',
      });
    }
    if (!roleCan(input.role, def.action)) {
      locks.push({
        kind: 'role',
        text: `Your role (${ROLE_NAMES[input.role] ?? input.role}) can't do this; ask an owner or admin.`,
      });
    }
    if (twoStepBlocked) {
      locks.push({
        kind: 'two_step',
        text: 'Turn on two-step sign-in in Settings › Security first.',
      });
    }
    if (def.approval) locks.push({ kind: 'approval', text: def.approval });
    const hard = locks.some((lock) => lock.kind !== 'approval');
    return {
      key: def.key,
      area: def.area,
      label: def.label,
      status: hard ? 'locked' : def.approval ? 'approval' : 'available',
      ai: def.ai,
      locks,
      path: def.path,
    };
  });
  return {
    plan: { id: plan.id, name: plan.name },
    role: input.role,
    twoStep: input.twoStep,
    features,
    warnings: planWarnings(plan, input),
  };
}

function planWarnings(plan: PlanDefinition, input: CliFeaturesInput): string[] {
  const out: string[] = [];
  const games = input.games;
  if (games && games.limit !== null && games.used >= games.limit) {
    const next = lowestPlan((other) => {
      const limit = other.limits.maxGames;
      return PLAN_RANK[other.id] > PLAN_RANK[plan.id] && (limit === null || limit > games.used);
    });
    out.push(
      `You use ${games.used} of ${games.limit} games on ${games.planName}.${next ? ` Another game needs ${next.name}.` : ''}`,
    );
  }
  const credits = input.credits;
  if (credits) {
    if (credits.available <= 0) out.push('You are out of shipLua credits for this month.');
    else if (credits.hardCap !== null && credits.spentThisPeriod >= credits.hardCap * 0.9) {
      out.push(
        `You have used ${credits.spentThisPeriod.toLocaleString('en-US')} of the ${credits.hardCap.toLocaleString('en-US')} credit monthly cap.`,
      );
    } else {
      const month = credits.available + credits.spentThisPeriod;
      if (credits.available < 25 || (month > 0 && credits.available / month <= 0.1)) {
        out.push(
          `Running low: ${credits.available.toLocaleString('en-US')} credits left this month.`,
        );
      }
    }
  }
  if (plan.limits.marketOpportunities !== null) {
    out.push(
      `Market shows your top ${plan.limits.marketOpportunities} opportunities on ${plan.name}.`,
    );
  }
  return out;
}
