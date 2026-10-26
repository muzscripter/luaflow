import {
  Activity,
  BarChart3,
  Boxes,
  Cable,
  Coins,
  CreditCard,
  LayoutGrid,
  ListChecks,
  Settings,
  ShieldCheck,
  Timer,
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
      { path: '/experiences', label: 'Experiences', icon: Boxes },
    ],
  },
  {
    label: 'Operate',
    items: [
      { path: '/audits', label: 'Audits', icon: ShieldCheck },
      { path: '/monetization', label: 'Monetization', icon: Coins },
      { path: '/analytics', label: 'Analytics', icon: BarChart3, soon: true },
      { path: '/operations', label: 'AI Operations', icon: ListChecks, soon: true },
      { path: '/automations', label: 'Automations', icon: Timer, soon: true },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { path: '/activity', label: 'Activity', icon: Activity },
      { path: '/integrations', label: 'Integrations', icon: Cable },
      { path: '/team', label: 'Team', icon: Users },
      { path: '/billing', label: 'Billing', icon: CreditCard },
      { path: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];
