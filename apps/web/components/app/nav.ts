import {
  BarChart3,
  Blocks,
  BookOpen,
  Bot,
  Cable,
  CalendarRange,
  CreditCard,
  Inbox,
  LayoutGrid,
  ListChecks,
  ListTodo,
  Rocket,
  ScrollText,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { RobuxIcon } from './robux-icon';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Query the item adds to its path. */
  query?: string;
  /** Shown with a "Soon" marker; the page explains what is coming and what works today. */
  soon?: boolean;
}

/** The items above the groups, Linear style: where your own attention goes. */
export const NAV_TOP: NavItem[] = [
  { path: '', label: 'Home', icon: LayoutGrid },
  { path: '/inbox', label: 'Inbox', icon: Inbox },
  { path: '/learn', label: 'Learn', icon: BookOpen },
  { path: '/whats-new', label: "What's new", icon: Sparkles },
  { path: '/agents', label: 'Agents', icon: Bot },
  { path: '/market', label: 'Market', icon: TrendingUp },
];

/**
 * Collapsible groups, studio-wide only. The label is also the key that remembers whether it is
 * folded. Everything about one game lives in that game's own menu (components/experience/nav.ts),
 * which replaces this one while you are inside the game; the games are listed by name above.
 */
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    // Studio-wide analytics. Monetization is revenue, kept apart from Plan and billing.
    label: 'Analytics',
    items: [
      { path: '/analytics', label: 'Insights', icon: BarChart3 },
      { path: '/monetization', label: 'Monetization', icon: RobuxIcon },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { path: '/tasks', label: 'Tasks', icon: ListTodo },
      { path: '/updates', label: 'Updates', icon: Rocket },
      { path: '/liveops', label: 'LiveOps', icon: CalendarRange },
    ],
  },
  {
    label: 'Studio',
    items: [
      { path: '/operations', label: 'Approvals and runs', icon: ListChecks },
      { path: '/team', label: 'Team', icon: Users },
      { path: '/integrations', label: 'Integrations', icon: Cable },
      { path: '/logs', label: 'Logs', icon: ScrollText },
    ],
  },
  {
    // The one Billing entry. /billing is unchanged; only where it sits in the menu moved.
    label: 'Settings',
    items: [
      { path: '/settings', label: 'Settings', icon: Settings },
      { path: '/modules', label: 'Modules', icon: Blocks },
      { path: '/billing', label: 'Plan and billing', icon: CreditCard },
    ],
  },
];
