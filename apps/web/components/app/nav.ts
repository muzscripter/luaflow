import {
  Bot,
  Cable,
  CalendarClock,
  CalendarRange,
  CircleUser,
  Inbox,
  LayoutGrid,
  LifeBuoy,
  Library,
  ListTodo,
  NotebookPen,
  Plug,
  Rocket,
  Send,
  Settings,
  TrendingUp,
  UserPlus,
  Users,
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
 * Collapsible groups. The label is also the key that remembers whether it is folded. Insights,
 * code reviews and the store live inside each experience, listed by name between Workspace and
 * Studio (see the shell); their studio-wide pages stay reachable from there.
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
      { path: '/help', label: 'Help and feedback', icon: LifeBuoy },
      { path: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

/** Setup steps worth trying, at the bottom of the sidebar until folded away. */
export const NAV_TRY: NavItem[] = [
  { path: '/team', label: 'Invite people', icon: UserPlus },
  { path: '/integrations', label: 'Connect Roblox', icon: Cable },
  { path: '/settings', label: 'Install the Studio plugin', icon: Plug, query: 'tab=studio' },
];
