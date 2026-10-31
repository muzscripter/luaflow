# shipLua product vision

> Game analytics, experimentation and live operations for Roblox, with AI that turns numbers
> into approved actions.

## Positioning

shipLua is an **AI-native Roblox game analytics and operations platform**. It started as a code
auditing tool (Guardian) with an agent attached; that work stays, but as one part of a larger
loop, not the product's identity.

**Tagline:** "Understand your players, optimize your game, and automate your live operations,
all from one AI-powered workspace."

Three capabilities, in this order on every surface (site, onboarding, navigation):

| Understand                                                                                                     | Optimize                                                                | Operate                                                                         |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Roblox analytics + shipLua SDK events: realtime, dashboards, explore, funnels, retention, monetization, health | Segments, A/B tests, remote configs, AI recommendations, anomaly alerts | Releases, LiveOps events, tasks, approvals, work log, code reviews, MCP and API |

## The loop that is the product

**Analytics → Explanation → Recommendation → Approved action → Measurement.**

GameAnalytics tells a studio "your tutorial has a high drop-off rate". shipLua says which steps,
what changed around the same time (a release, an experiment, a crash spike), proposes an
experiment with a control, a variant, a primary metric and guardrails, prepares it for a
person to approve, and then reads the result honestly ("no detectable difference yet, you need
about 4,100 players per variant").

Every feature is judged by whether it shortens that loop.

## Who it is for

1. **Small Roblox studios (2 to 20 people)** running one to five live experiences. They have no
   data team. They need the right five numbers, plain explanations and safe tools to test ideas.
2. **Solo developers** who want "what should I work on next" grounded in their own data.
3. **Publishers and studio managers** with a portfolio who need to see which game needs attention.

Roles at sign-up (Game developer, Designer, Data analyst, Monetization, LiveOps, Marketing,
Publisher/Studio manager, Founder) personalize the first dashboards and suggested prompts.
They never grant permissions: authorization is the org role (`@luaflow/policy`).

## Differentiators

1. **Roblox-native.** Data from Roblox's own Analytics Query API (retention, revenue, crash
   rate, acquisition funnel) side by side with shipLua SDK events, each labelled with its source.
   PlaceVersion, place, server and Robux are first-class, not afterthoughts.
2. **Setup in minutes.** One ModuleScript, one Secrets entry, a "waiting for first event" screen
   that turns green on its own, and test keys so Studio play sessions never pollute live data.
3. **Actionable AI.** The agent answers with numbers it fetched through structured tools, cites
   the source, date range and freshness, and proposes concrete tasks or experiments that a
   person approves.
4. **Development connected to analytics.** Releases, code reviews, the Studio plugin and the
   MCP server live next to the numbers, so "what happened after my last update" has an answer.
5. **Honest by construction.** No fabricated metrics, no forecasts without enough history, no
   "significant" without a test, demo data always badged.

## Experience principles

- **Scope is always visible.** Organization → Experience → page. Org pages are about running a
  studio; experience pages are about one game.
- **Calm, not loud.** One clear page header, secondary tabs, a controls row, then content. No
  wall of cards, no giant AI banner, no upsell on every page.
- **Every empty page teaches.** It says what is missing, why, and links to the one next step.
- **Navigation works without AI.** The agent is an accelerator, never the only way to do a task.
- **People approve anything that touches live players.** Launching an experiment, publishing a
  config, changing a product or publishing an event is a human action, audited.
- **Children's data is treated carefully.** Pseudonymous player keys, no raw Roblox ids at rest,
  small allow-listed properties, aggregate views by default.

## Non-goals for now

- Paid UA campaign management (Roblox has no ads API; we plan and record, never touch campaigns).
- Arbitrary SQL for customers or for the AI.
- A desktop app (the Studio plugin plus web dashboard covers it).
- Market intelligence on other studios' games beyond Roblox's own benchmarks.
