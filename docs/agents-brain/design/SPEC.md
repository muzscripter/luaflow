> **FINAL**: approved by the Design Reviewer, Oct 29 2026.

# shipLua Agents tab + Brain: design spec (draft, not shipped)

Source: luaflow#156 comment 6513106023, DESIGN.md (ops-combined). Replaces the single chat in the Agent tab. Design only.

## Naming

- Tab: **Agents**. A single unit: **Agent** (for example, "Retention Agent"). The coordinator is called **Brain** and is listed as an Agent. Never "AI", "bot", "orchestrator" or "deterministic".
- Sub-nav: Team · Brain · Threads · Approvals · Spend.

## Screens (mockups in this folder, 1440x900)

1. **Team** (01, empty 01b): a teammates-style table with avatar, name, one-line role, status (square dot plus text), schedule, monthly spend, an On switch and Open chat. A workspace switch in the header turns all Agents on or off. Temporary Agents are labeled "(temporary)", and the plan limits are listed underneath.
2. **New Agent** (02): five steps: Name and role, Tools, Model, Schedule, Review. Tools are checkboxes: read game, propose code changes (as diffs), run Studio tests, analytics, LiveOps (always needs approval), create other Agents (Brain only by default). The Agent also gets a monthly limit and a live preview card.
3. **Agent chat** (03): messages plus action cards. A code card shows the file path, the line count and a unified diff, with a test result and the buttons Reject (danger) and Apply (brand). A tool-run card is included too. The right rail shows status, spend against the limit, the activity log and Pause. When the box is empty, Send is disabled but stays legible (surface-3 fill, fg-3 text, visible border).
4. **Threads** (04): Agent-to-Agent conversations, listed as "Sender → Receiver" with task and state. The detail view shows the task brief and budget, hand-off chips that link to sub-threads, and a done summary with spend.
5. **Brain run** (05): numbered stepper Plan → Hand off to Agents → Review → Your approval (numbers or ✓, no hollow circles). The page also shows the run budget bar, the Agent count and depth cap, a table of handed-off tasks, a "Ready for your approval" call to action and the plan text. The header has a schedule switch ("Brain runs every 24h") and Run now.
6. **Approvals** (06, empty 06b): one line per request with checkbox, summary, Agent, type (Live game / Money), how long it has waited, and Deny / Approve always / Approve. A bar on top handles a batch ("2 selected": Deny 2 / Approve 2). "Approve always" is disabled for Money.
7. **Spend** (07): three KPI panels, a per-Agent table showing use against limit, and a 14-day bar chart in chart-1/chart-2.
8. **Pause and stop** (08, stopped state 08b): per-Agent switches plus a danger-bordered "Stop all Agents" panel. When everything is stopped, a red banner shows across the app with a "Turn Agents back on" button, and Approvals still work.

## Decisions (rev 2, Oct 29)

- **Buttons:** one cobalt #2f5bff main action per view. Other primary buttons are white on dark (`primary`), the rest are grey (`secondary`). Accent #93a4f4 is never used as a fill.
- **Apply vs Request approval:** Apply changes only the Studio place (sandbox), needs no approval, and has one-step Undo. Anything that touches the live game, money, Robux or prices, player messages, or deletes shows **Request approval** (white) and goes to Approvals. 03 shows both cards plus an Undo row.
- **Approve always:** covers this Agent + this action type + this game, expires after 30 days, and can be revoked in Settings › Permissions (09). It is disabled (still readable) for live-game and money requests and enabled for player messages and Studio deletes.
- **Temporary Agents:** never in the Team list. They appear only inside the Brain run (05), each with a **Keep as teammate** button.
- **Example data:** models, prices and limits are marked with small italic "Example" notes.

## Visual rules applied

Tokens are taken from DESIGN.md only: canvas #09090b, surface #111114/#18181b/#1f1f23, line #222226, fg ladder, brand #2f5bff, accent #93a4f4 (focus, chart, links), ok/warn/danger only for real states. Type is Geist and Geist Mono (Mono for code, IDs and money). Radii are 6/8/10, borders are hairlines, there is no grain and no glow. The only edge-lit surface is the Brain run stepper. Badges are avoided, and type is shown as plain text. Each view has one brand button, except the Approvals batch bar and diff cards (see Q1).

## Data model sketch

- Agent {id, name, role, instructions, tools[], model, schedule, monthlyLimit, status, temporary, parentRunId, createdBy}
- Run {id, goal, plan, stage, budget, spent, agentIds, depth}
- Thread {id, fromAgent, toAgent, task, budget, messages[], state, runId}
- Action {id, agentId, kind: diff|test|liveops|money, payload, state, approvalId}
- Approval (reuse #179) {id, actionId, kind, summary, rule: once|always}
- Limits per plan: maxAgents (8), maxDepth (2), runBudget ($3.00). Example values only.

## Open questions and contradictions

1. ~~Primary button colour~~ (resolved in rev 2). Was: The reviewer says primary buttons should be accent blue. In DESIGN.md, `primary` in dark mode is fg-on-bg (white), `brand` cobalt is limited to one per view, and accent (#93a4f4) is for focus, links and charts only, never fills. I used **brand cobalt** for the main action. Rows that repeat Apply/Approve use secondary buttons, so cobalt stays scarce. Please confirm.
2. **Warn colour.** The paused status uses the warn coral (#eb9f86), not yellow. OK?
3. ~~Resolved: Agent + action type + game, 30 days.~~ Was: Does "Approve always" have an expiry or a scope beyond "same Agent + same kind of change"?
4. ~~Resolved: only in the Brain run.~~ Was: Should temporary Agents stay in the Team list or only appear inside their Brain run?
5. The model names ("shipLua Standard") and prices are placeholders. Which models and pricing apply per plan?
6. The token source of truth is `apps/web/app/globals.css`. I read the tokens from the DESIGN.md front-matter but did not diff them against globals.css.

7. ~~Resolved (Mika): Permissions lives under Settings › Permissions.~~

## Rev 3: Design Reviewer fixes (Oct 29)

- 07 Spend: each KPI has an icon and a ▲/▼ % vs last month. The chart has y-axis ticks ($0 / $0.40 / $0.80), a hover tooltip (Oct 26 · $0.80 · 3 runs) and an outlined "Today" bar. Name and limit columns don't wrap.
- 02 New Agent: the stepper is now Name and role → Tools → Model → Schedule and limit → Review. 02 shows Tools, 02b Model, 02c Schedule and limit.
- 08c: confirmation before stopping ("Stop 5 Agents? Nothing is applied… Approvals still work.") with Cancel and a solid danger Stop button.
- 06: a 5s undo toast after Deny. 06c: confirmation for batch Deny. 03: an undo toast after Reject.
- 10 Feedback states: Apply, Approve and Run now each go loading → done, with a toast. The on/off switch has a pending state. Also covers 5s undo and an error state.
- 01b: there is no New Agent button in the header while the list is empty, so the view has a single cobalt button.
- Sub-nav: added "Pause and stop" (highlighted on 08 and 08c). The parent "Agents" is no longer highlighted, only the child page.
- Budget bars use fg-2 fills, not accent.
- 05: Run now shows the cost hint "≈$0.90 of $3.00 budget".
- 06: the disabled "Approve always" on the money row has the tooltip "Money changes always need approval". The live-game rows carry the same idea in a title attribute.

## Rev 4: final polish (Oct 29)

- 07: bars are fg-2 grey. Only the Today bar and the hovered bar are accent blue. "Brain runs ▼4%" is neutral grey, not red.
- 06: the disabled "Approve always" on live-game and money rows has a real tooltip (not a native title). It opens on hover, on keyboard focus (focus ring shown) and on tap. 06 shows the live-game tooltip and 06d the money tooltip, one open at a time as in the real UI, and sits above the button so it doesn't cover the From column. The undo toast text has a max width with an ellipsis before the 5s timer.
- 09: moved to Settings › Permissions (nav and breadcrumb). Revoke is a quiet ghost text button that turns red on hover, and revoking shows a "Revoked …" toast with a 5s Undo.
- 10: the error row has a dismiss × button.

## Rev 5

- **Paused state is grey now.** It used warn coral before; now it's a neutral grey dot (fg-4 #8b8b96), and the label always says "Paused". Red is only for errors and stops.
- **Real models and credits.** These come from `packages/billing/src/pricing.ts`, `credits.ts` and `catalog.ts` on ops-combined.
  - Credits = max(1, ceil(list cost in cents x 1.5)). Free or mock jobs cost 0. The 1.5 markup is the `CreditLedger` default (`markup ?? 1.5`).
  - The app shows users credits, not dollars. Dollars appear only on plan and top-up prices.
  - Model step, in credits per 1M tokens (input / output):
    - Claude Haiku 5.5: 15 / 75 (prompts over 100K tokens: 75 / 375)
    - Claude Sonnet 5.5: 300 / 1,500
    - Claude Opus 5.5: 600 / 3,000
    - Fable 5.1 isn't offered here.
  - An Agent run holds up to 60 credits and returns the unused part (`HOLD_CREDITS.agent_run`, sized at Opus 5.5 rates).
  - A job won't start when the balance is under 5 credits (`MIN_START_CREDITS`).
  - Example data: every spend amount, the per-Agent monthly limits, the 300-credit Brain run budget and the 2,500-credit workspace limit. (The real plan allowances are 200, 1,000, 3,000 and 8,000 credits a month.)
  - The display names "Claude Sonnet 5.5" etc. are taken from the model ids. I didn't find a user-facing model-name map.
- **Token drift fixed against `apps/web/app/globals.css`** (dark theme). See the report for the list.

## Rev 6

- 07 Spend: the ▲12% next to "Spent this month" is neutral grey (fg-2) now, not the warning colour.
- 02c Schedule and limit: the billing note is replaced by one quiet line, "Each run uses credits." 02b still says where the model rates come from.

## Final pass

- 02c: removed the "Each run uses credits." line. The Monthly limit hint stays.
- 07: the hover tooltip doesn't wrap, so "80 credits · 3 runs" stays on one line.
