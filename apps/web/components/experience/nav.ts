import {
  Activity,
  CalendarClock,
  Cable,
  Compass,
  FlaskConical,
  Filter,
  HeartPulse,
  House,
  Lightbulb,
  LayoutDashboard,
  MessageSquareText,
  Repeat,
  Rocket,
  Scale,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { RobuxIcon } from '@/components/app/robux-icon';
import { ANALYTICS_ROUTES } from '@/lib/analytics-routes';

export interface ExperienceNavItem {
  /** Appended to the experience's own path; '' is Game home. */
  slug: string;
  label: string;
  icon: LucideIcon;
}

const ICONS: Record<string, LucideIcon> = {
  realtime: Activity,
  dashboards: LayoutDashboard,
  explore: Compass,
  funnels: Filter,
  engagement: Repeat,
  monetization: RobuxIcon,
  health: HeartPulse,
  segments: Users,
  experiments: FlaskConical,
  configs: SlidersHorizontal,
  integration: Cable,
};

const analytics = (group: string): ExperienceNavItem[] =>
  ANALYTICS_ROUTES.filter((route) => route.group === group).map((route) => ({
    slug: route.slug,
    label: route.label,
    icon: ICONS[route.slug] ?? Compass,
  }));

/**
 * One game's own menu, GameAnalytics style: nothing studio-wide lives here, and nothing about a
 * single game lives in the studio menu.
 */
export const EXPERIENCE_NAV: { label: string; items: ExperienceNavItem[] }[] = [
  {
    label: 'Overview',
    items: [
      { slug: '', label: 'Game home', icon: House },
      ...analytics('Overview'),
      { slug: 'checklist', label: 'Checklist', icon: Lightbulb },
      { slug: 'launch', label: 'Launch prep', icon: Rocket },
    ],
  },
  {
    label: 'Grow',
    items: [
      { slug: 'updates', label: 'Update plans', icon: CalendarClock },
      { slug: 'funding', label: 'Campaigns', icon: Wallet },
      { slug: 'valuation', label: 'Valuation', icon: Scale },
    ],
  },
  { label: 'Analytics', items: analytics('Analytics') },
  { label: 'Experiments', items: analytics('Experiments') },
  {
    label: 'Build',
    items: [
      { slug: 'reviews', label: 'Code reviews', icon: ShieldCheck },
      { slug: 'feedback', label: 'Player feedback', icon: MessageSquareText },
    ],
  },
  {
    label: 'Configure',
    items: [
      ...analytics('Configure'),
      { slug: 'settings', label: 'Game settings', icon: Settings },
    ],
  },
];

/**
 * The game menu shows at most 7 links; every other page sits under "More", folded until opened
 * (or while you are on one of its pages). Command search still finds every page.
 */
export const GAME_NAV_MAIN: readonly string[] = [
  '',
  'engagement',
  'monetization',
  'health',
  'funnels',
  'experiments',
  'updates',
];

export function splitGameNav(items: readonly ExperienceNavItem[]): {
  main: ExperienceNavItem[];
  more: ExperienceNavItem[];
} {
  const main = GAME_NAV_MAIN.flatMap((slug) => items.filter((item) => item.slug === slug));
  return { main, more: items.filter((item) => !GAME_NAV_MAIN.includes(item.slug)) };
}

/** Extra words for command search. The visible label stays the menu name. */
export const EXPERIENCE_SEARCH_KEYWORDS: Record<string, string[]> = {
  funnels: ['funnel', 'funnels', 'conversion', 'drop-off', 'drop off'],
  explore: [
    'query',
    'metric',
    'chart',
    'distribution',
    'distributions',
    'percentile',
    'histogram',
    'player spread',
  ],
  realtime: ['live', 'events', 'debugger'],
  engagement: ['retention', 'session'],
  monetization: ['revenue', 'robux', 'purchase'],
  health: ['crash', 'memory', 'fps', 'anomalies', 'anomaly', 'alert', 'spike'],
  integration: ['sdk', 'ingest', 'connect'],
  funding: ['funding', 'budget', 'spend', 'campaign'],
  updates: ['update planner', 'planner', 'release'],
  valuation: ['value', 'worth', 'sell', 'devex', 'projection'],
  checklist: ['playbook', 'checklist', 'ideas', 'to do', 'done', 'not applicable'],
  launch: ['launch', 'launch steps', 'readiness', 'go live', 'pre-launch'],
};

/** The label of the section a path is on, for the breadcrumb. */
export function experienceSectionLabel(slug: string): string {
  for (const group of EXPERIENCE_NAV) {
    const item = group.items.find((entry) => entry.slug === slug);
    if (item) return item.label;
  }
  return slug === 'audits' ? 'Code reviews' : 'Game home';
}
