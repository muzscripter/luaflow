import {
  Bot,
  Cable,
  CreditCard,
  CalendarClock,
  CalendarRange,
  CircleUser,
  Inbox,
  LayoutGrid,
  Library,
  ListTodo,
  NotebookPen,
  Rocket,
  ScrollText,
  Send,
  Settings,
  Users,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Query the item adds to its path, e.g. "assignee=me" for My tasks. */
  query?: string;
  /** Shown with a "Soon" marker; the page explains what is coming and what works today. */
  soon?: boolean;
}

/** The items above the groups, Linear style: where your own attention goes. */
export const NAV_TOP: NavItem[] = [
  { path: '', label: 'Home', icon: LayoutGrid },
  { path: '/inbox', label: 'Inbox', icon: Inbox },
  { path: '/tasks', label: 'My tasks', icon: CircleUser, query: 'assignee=me' },
  { path: '/ai', label: 'Agent', icon: Send },
  { path: '/market', label: 'Market', icon: TrendingUp },
];

/**
 * Collapsible groups, studio-wide only. The label is also the key that remembers whether it is
 * folded. Everything about one game lives in that game's own menu (components/experience/nav.ts),
 * which replaces this one while you are inside the game; the games are listed by name above.
 */
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Workspace',
    items: [
      { path: '/tasks', label: 'Tasks', icon: ListTodo },
      { path: '/work-log', label: 'Work log', icon: NotebookPen },
      { path: '/releases', label: 'Releases', icon: Rocket },
      { path: '/liveops', label: 'LiveOps', icon: CalendarRange },
      { path: '/library', label: 'Library', icon: Library },
      { path: '/scheduled', label: 'Scheduled', icon: CalendarClock },
    ],
  },
  {
    label: 'Studio',
    items: [
      { path: '/operations', label: 'Agents and approvals', icon: Bot },
      { path: '/team', label: 'Team', icon: Users },
      { path: '/integrations', label: 'Integrations', icon: Cable },
      { path: '/logs', label: 'Logs', icon: ScrollText },
      { path: '/billing', label: 'Plan and billing', icon: CreditCard },
      { path: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];
