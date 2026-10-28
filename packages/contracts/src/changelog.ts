// The public changelog. Newest first. Add an entry when a change reaches the live site, never
// before: the website, the dashboard What's new panel and the RSS feed all read this list.
// It is not part of the inbox, so shipping a note does not mark anyone's inbox unread.

export type ChangeTag = 'new' | 'improved' | 'fixed';

export interface ChangelogEntry {
  /** Stable id, used in links (/changelog#id) and What's new read state. Never change it. */
  id: string;
  /** Calendar date it went live, YYYY-MM-DD. */
  date: string;
  title: string;
  summary: string;
  changes: { tag: ChangeTag; text: string }[];
}

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    id: '2026-10-27-help-and-feedback',
    date: '2026-10-27',
    title: 'Help and feedback, status page and inbox',
    summary:
      'Report a problem from anywhere in the dashboard, follow what happens to it, and see the problems we already know about.',
    changes: [
      { tag: 'new', text: 'Report a problem or share an idea from the account menu.' },
      {
        tag: 'new',
        text: 'Help and feedback page with your reports, their status and our replies.',
      },
      {
        tag: 'new',
        text: 'Public status page with known issues and what to do until they are fixed.',
      },
      {
        tag: 'new',
        text: '"I have this too" on known issues, so we fix the widest problems first.',
      },
      { tag: 'new', text: 'Inbox for announcements, product updates and replies to your reports.' },
      { tag: 'new', text: 'This changelog, with an RSS feed.' },
    ],
  },
  {
    id: '2026-10-27-ai-workspace-insights',
    date: '2026-10-27',
    title: 'AI workspace and Insights',
    summary:
      'A full-page AI workspace for your studio, and daily Roblox numbers for every experience you connect.',
    changes: [
      {
        tag: 'new',
        text: 'AI workspace: pick a model, get answers with sources, watch each step live.',
      },
      { tag: 'new', text: 'Work plans and checkpoints you approve before anything changes.' },
      { tag: 'new', text: 'Quick ask from anywhere with Ctrl+K or Cmd+K.' },
      {
        tag: 'new',
        text: 'Insights: daily active users, retention, session length, crash rate and revenue from Roblox.',
      },
      {
        tag: 'new',
        text: '"After release" on each release, showing how numbers moved (timing, not a cause).',
      },
      { tag: 'new', text: 'Roblox alert webhooks, checked with a signature.' },
      {
        tag: 'improved',
        text: 'Studio plugin: first-run panel, version and update notice, cleaner installs.',
      },
      {
        tag: 'improved',
        text: 'AI tools: Disconnect, a clear revoked state and PowerShell install commands.',
      },
      { tag: 'fixed', text: 'Studio installers and the plugin now use the public site address.' },
    ],
  },
  {
    id: '2026-10-27-liveops-conversations',
    date: '2026-10-27',
    title: 'LiveOps, conversations and studio details',
    summary: 'Plan events on a calendar, keep assistant conversations, and set up your studio.',
    changes: [
      {
        tag: 'new',
        text: 'LiveOps calendar for events, sales and seasons, with readiness from prep tasks.',
      },
      { tag: 'new', text: 'Assistant conversations are saved so you can pick them up later.' },
      { tag: 'new', text: 'AI plans arrive in Approvals before anything is created.' },
      { tag: 'new', text: 'Install cards for connecting ShipLua to your AI coding tools.' },
      {
        tag: 'new',
        text: 'Studio description, icon and Roblox group; invite links; roles in the switcher.',
      },
      { tag: 'fixed', text: 'Email library updated for three address-parsing advisories.' },
    ],
  },
  {
    id: '2026-10-26-agents-charts',
    date: '2026-10-26',
    title: 'Agents and charts on real data',
    summary: 'Supervised agents that propose work, and charts drawn from your own numbers.',
    changes: [
      { tag: 'new', text: 'Agents with a gated step loop, recorded steps and schedules.' },
      {
        tag: 'new',
        text: 'Sparklines on the briefing, Guardian trends and proposals on the home page.',
      },
      {
        tag: 'new',
        text: 'Assistant redesign: prompt box, suggestions, sources and confirmation cards.',
      },
      { tag: 'new', text: 'ShipLua MCP server so your coding tools can read your studio.' },
      { tag: 'improved', text: 'Sign in with Roblox; only providers that are set up are shown.' },
    ],
  },
  {
    id: '2026-10-26-studio-command-center',
    date: '2026-10-26',
    title: 'Tasks, releases and the studio command center',
    summary: 'Plan work in ShipLua and turn Guardian findings into tasks.',
    changes: [
      { tag: 'new', text: 'Tasks with a board, dependencies and comments.' },
      { tag: 'new', text: 'Releases with their tasks and progress.' },
      { tag: 'new', text: 'Turn a Guardian finding into a task in one step.' },
      { tag: 'new', text: 'Roblox Studio plugin with code sign-in.' },
      { tag: 'new', text: 'Game health from Roblox analytics, and an opt-in AI script review.' },
    ],
  },
];
