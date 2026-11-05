# Dashboard flow

How the app is laid out and how one game's Overview discloses detail, top to bottom. Read this before moving pages around. Real data or an honest empty state; never fake metrics. Source of truth for the menus: `apps/web/components/app/nav.ts` (studio) and `apps/web/components/experience/nav.ts` (one game).

## Two menus

While you are in a studio, the sidebar is studio-wide only. Opening a game swaps it for that game's own menu. Nothing about one game lives in the studio menu, and nothing studio-wide lives in a game's menu.

**Studio menu**

| Group     | Pages                                          |
| --------- | ---------------------------------------------- |
| Top       | Home, Inbox, Learn, What's new, Agents, Market |
| Analytics | Insights, Monetization                         |
| Workspace | Tasks, Updates, LiveOps                        |
| Studio    | Approvals and runs, Team, Integrations, Logs   |
| Settings  | Settings, Modules, Plan and billing            |
| Games     | Each game by name, listed above the groups     |

**Game menu**

| Group       | Pages                                                   |
| ----------- | ------------------------------------------------------- |
| Overview    | Game home, Realtime, Dashboards, Checklist, Launch prep |
| Grow        | Update plans, Campaigns, Valuation                      |
| Analytics   | Explore, Funnels, Engagement, Monetization, Health      |
| Experiments | Segments, A/B testing, Remote configs                   |
| Build       | Code reviews, Player feedback                           |
| Configure   | Integration, Game settings                              |

## Game home

Tabs: Overview (default), Analytics, Reports, Notifications. The tab is kept in `?tab=`. A game that is not connected to analytics shows the connect steps instead of numbers.

Overview, top to bottom (each block is a step further into detail):

1. **Live pulse** - players on right now.
2. **Scorecard and goals** - where the game stands against its goals.
3. **How it's doing** - KPI tiles for the watched metrics. A percentile bar appears only for metrics that have benchmarks. Picking a tile drives the chart below.
4. **What changed** - trend for the picked metric. "Compare" (two date ranges, or update vs update) is folded.
5. **Why - focus** - the AI briefing built from real attention items and insights. Empty states say what to connect.
6. **What shipLua is doing** - scheduled, running and awaiting-approval work from real job and agent state. No simulated progress.
7. **Health, Revenue, Updates** - three side panels. Revenue labels actual versus estimated, and flags demo numbers.
8. **More (folded)** - scheduled events and thumbnail tests.

Analytics tab: retention, revenue, engagement and peak players. Reports: competitor radar, worth asking, ad readiness. Notifications: anomalies and the alert webhook.

## Related surfaces

| Surface                    | Role                                                           |
| -------------------------- | -------------------------------------------------------------- |
| AI assistant (`/ai`)       | Chat and Library. Answer style is a per-member setting (below) |
| Update plans (`…/updates`) | Next-update plan and ship timing for one game                  |
| Checklist (`…/checklist`)  | Ideas that fit the game; setup questions are secondary         |
| Agents and approvals       | Scheduled watchers, run history, accepting proposals           |

## Words used on these pages

- **Default game** (Settings, Your agent): the game the assistant assumes when you do not pick one.
- **Measured / Thin data / Not measured** (Update plans): how the ship-time suggestion was found. "Not measured" means the hour is a general default, not from this game's players.

## Answer style

One setting per member and studio, in Settings under Your agent (`member_preferences.agent_tone`): Understanding, Professional (default), Scientist, Learning. It only changes how the AI words answers: the data, citations, tools and permissions are identical in every style. Understanding and Learning ask for plain titles instead of raw ids; the page also replaces any raw playbook or checklist id it finds in an answer, except in Scientist, which keeps ids so a figure can be traced.
