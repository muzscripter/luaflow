import {
  Activity,
  BarChart3,
  Boxes,
  Cable,
  CalendarRange,
  Coins,
  CreditCard,
  LayoutGrid,
  ListTodo,
  Rocket,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Shown with a "Soon" marker; the page explains what is coming and what works today. */
  soon?: boolean;
}

export const NAV_GROUPS: { label: string | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [
      { path: '', label: 'Overview', icon: LayoutGrid },
      { path: '/tasks', label: 'Tasks', icon: ListTodo },
      { path: '/releases', label: 'Releases', icon: Rocket },
      { path: '/experiences', label: 'Experiences', icon: Boxes },
    ],
  },
  {
    label: 'Games',
    items: [
      { path: '/audits', label: 'Guardian', icon: ShieldCheck },
      { path: '/monetization', label: 'Monetization', icon: Coins },
    ],
  },
  {
    // Planned areas stay grouped and marked so they never read as working features.
    label: 'Planned',
    items: [
      { path: '/operations', label: 'AI Operations', icon: Sparkles, soon: true },
      { path: '/liveops', label: 'LiveOps', icon: CalendarRange, soon: true },
      { path: '/analytics', label: 'Analytics', icon: BarChart3, soon: true },
    ],
  },
  {
    label: 'Studio',
    items: [
      { path: '/team', label: 'Team', icon: Users },
      { path: '/activity', label: 'Activity', icon: Activity },
      { path: '/integrations', label: 'Integrations', icon: Cable },
      { path: '/billing', label: 'Billing', icon: CreditCard },
      { path: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];
