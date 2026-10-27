import {
  Activity,
  BarChart3,
  Bot,
  Boxes,
  Cable,
  CalendarRange,
  Coins,
  CreditCard,
  LayoutGrid,
  LifeBuoy,
  ListTodo,
  NotebookPen,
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
      { path: '', label: 'Home', icon: LayoutGrid },
      { path: '/ai', label: 'AI workspace', icon: Sparkles },
    ],
  },
  {
    label: 'Work',
    items: [
      { path: '/tasks', label: 'Tasks', icon: ListTodo },
      { path: '/work-log', label: 'Work log', icon: NotebookPen },
      { path: '/releases', label: 'Releases', icon: Rocket },
      { path: '/liveops', label: 'LiveOps', icon: CalendarRange },
    ],
  },
  {
    label: 'Game',
    items: [
      { path: '/experiences', label: 'Experiences', icon: Boxes },
      { path: '/analytics', label: 'Insights', icon: BarChart3 },
      { path: '/audits', label: 'Guardian', icon: ShieldCheck },
      { path: '/monetization', label: 'Monetization', icon: Coins },
    ],
  },
  {
    label: 'Studio',
    items: [
      { path: '/operations', label: 'Agents and approvals', icon: Bot },
      { path: '/team', label: 'Team', icon: Users },
      { path: '/activity', label: 'Activity', icon: Activity },
      { path: '/integrations', label: 'Integrations', icon: Cable },
      { path: '/billing', label: 'Billing', icon: CreditCard },
      { path: '/settings', label: 'Settings', icon: Settings },
      { path: '/help', label: 'Help and feedback', icon: LifeBuoy },
    ],
  },
];
