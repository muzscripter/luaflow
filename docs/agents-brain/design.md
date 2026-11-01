# Agents tab + Brain: design

> Planning record. The Agents tab MVP shipped in #209 (`/agents`, D7 naming, `/brain` redirects); where this differs from the code, the code is what ships.

This builds on the approved mockups in [`design/`](design/) (rev 6, final pass, approved by the
Design Reviewer on Oct 29 2026) and their spec [`design/SPEC.md`](design/SPEC.md). It does not
redo them. It indexes each mockup against the spec, records what the plan
([`plan.md`](plan.md)) adds, folds in the Improver's ranked list and lists the gaps.

Visual rules are unchanged: `DESIGN.md` tokens from `apps/web/app/globals.css` (dark canvas
#09090b, surfaces #111114/#18181b/#1f1f23, hairline #222226, one cobalt #2f5bff main action per
view, accent #93a4f4 only for focus, links and charts, Geist and Geist Mono, radii 6/8/10, no
grain, no glow). Brand in copy is **shipLua**. Never "AI", "bot" or "orchestrator" for an Agent
(SPEC naming).

## 1. Spec items

From luaflow#156 comment 6513106023 (S1–S6) and the screen list in 6513299038 (screens A–H).

| ID  | Item                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Agents are created like bots: name, role, instructions, tools, model, schedule; own chat, memory and activity log; listed like teammates                      |
| S2  | Agents use real tools (shipLua MCP, Studio through the plugin/CLI bridge, analytics, A/B, funnels, LiveOps)                                                   |
| S3  | Agents message each other, hand off, wait, report back; threads shown                                                                                         |
| S4  | Agents create agents (temporary specialists), capped per plan (agents, depth, run budget), shown in UI                                                        |
| S5  | Brain coordinates: plan, delegate, review, final approval; 24h schedule; can be turned off                                                                    |
| S6  | Live game and money need the owner (Approvals); every action is a card with a diff; spend per agent                                                           |
| A–H | Screens: agent list, create-agent, agent chat with action cards and diffs, agent-to-agent threads, Brain run view, Approvals inbox, spend, pause/off switches |

Approval model (6513299038): Auto / Reviewer agent / Owner via Approvals; Approve / Approve
always / Deny; sandbox and diffs with one-step Undo; audit log; per-agent pause; master off
switch; start strict.

## 2. Mockup index

All mockups are 1440x900, dark, with a PNG next to each HTML file.

| File                                                                        | Screen                        | Covers                         | Notes for the build (from plan.md)                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------- | ----------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [01-agent-list.html](design/01-agent-list.html)                             | Team                          | A, S1, S4 (limits), S6 (spend) | Rows are `Agent` with `kind` SPECIALIST/CUSTOM plus the Brain. TEMPORARY never listed. Header switch = master stop (`POST agents/stop`). Plan limits come from `AiPlanTerms`.                                                                                                                                              |
| [01b-agent-list-empty.html](design/01b-agent-list-empty.html)               | Team, empty                   | A                              | After seeding (plan PR 6) a studio is never empty of the Brain and specialists; keep for studios that delete them all.                                                                                                                                                                                                     |
| [02-create-agent.html](design/02-create-agent.html)                         | New Agent, Tools step         | B, S1, S2                      | Tool checkboxes map to `reads[]` and `writes[]`. "Create other Agents" maps to `agent.spawn`, Brain only by default. LiveOps shows "always needs approval" (Owner tier).                                                                                                                                                   |
| [02b-create-agent-model.html](design/02b-create-agent-model.html)           | New Agent, Model step         | B, S1                          | Rates from `pricing.ts`; list from `GET ai/models` (`model-roster.ts`).                                                                                                                                                                                                                                                    |
| [02c-create-agent-schedule.html](design/02c-create-agent-schedule.html)     | New Agent, Schedule and limit | B, S1                          | `schedule` (`AgentSchedule`) and `monthlyCreditLimit`.                                                                                                                                                                                                                                                                     |
| [03-agent-chat.html](design/03-agent-chat.html)                             | Agent chat with action cards  | C, S1, S2, S6                  | Chat = `Conversation` with `agentId`. Code card = `AgentAction` `STUDIO_DIFF`; Apply = Studio place only, one-step Undo; price card = `MONEY`, "Request approval". Tool-run card = `TOOL_RUN`/`STUDIO_TEST`. Right rail = `GET agents/:id/activity`.                                                                       |
| [04-agent-threads.html](design/04-agent-threads.html)                       | Threads                       | D, S3                          | `AgentThread` list ("Sender → Receiver", state), detail with task brief, per-thread budget, hand-off chips to `parentThreadId` children, done summary with spend.                                                                                                                                                          |
| [05-brain-run.html](design/05-brain-run.html)                               | Brain run                     | E, S4, S5                      | Stepper = `AgentRun.stage` (Plan → Hand off → Review → Your approval). Budget bar = root `budgetCredits` vs tree spend. "3 of 8 Agents · 2 levels deep max" = `maxAgents`/`maxSpawnDepth`. Temporary Agents with "Keep as teammate" (`POST agents/:id/keep`). Header switch = `brainEnabled`; Run now shows the cost hint. |
| [06-approvals.html](design/06-approvals.html)                               | Approvals                     | F, S6                          | #179 inbox with `AGENT_ACTION` drafts. Approve always disabled for live game and money (tooltip). Batch bar, 5s undo toast after Deny.                                                                                                                                                                                     |
| [06b-approvals-empty.html](design/06b-approvals-empty.html)                 | Approvals, empty              | F                              |                                                                                                                                                                                                                                                                                                                            |
| [06c-batch-deny-confirm.html](design/06c-batch-deny-confirm.html)           | Batch Deny confirm            | F                              |                                                                                                                                                                                                                                                                                                                            |
| [06d-approvals-money-tooltip.html](design/06d-approvals-money-tooltip.html) | Money tooltip                 | F, S6                          | "Money changes always need approval."                                                                                                                                                                                                                                                                                      |
| [07-spend.html](design/07-spend.html)                                       | Spend                         | G, S6                          | `GET agents/spend?days=14`: KPIs, per-agent use against limit, 14-day bars. Credits, not dollars.                                                                                                                                                                                                                          |
| [08-pause-controls.html](design/08-pause-controls.html)                     | Pause and stop                | H                              | Per-agent pause (`POST agents/:id/pause`), danger-bordered Stop all.                                                                                                                                                                                                                                                       |
| [08b-all-stopped.html](design/08b-all-stopped.html)                         | All stopped                   | H                              | App-wide red banner; Approvals still work (plan section 3, rule 9).                                                                                                                                                                                                                                                        |
| [08c-stop-all-confirm.html](design/08c-stop-all-confirm.html)               | Stop all confirm              | H                              |                                                                                                                                                                                                                                                                                                                            |
| [09-permissions.html](design/09-permissions.html)                           | Settings › Permissions        | F (Approve always)             | `AgentGrant` list, revoke with 5s undo.                                                                                                                                                                                                                                                                                    |
| [10-feedback-states.html](design/10-feedback-states.html)                   | Feedback states               | all                            | Loading → done toasts, pending switch, undo, error with dismiss.                                                                                                                                                                                                                                                           |

Every screen in the A–H list has an approved mockup, so this PR adds **no new mockups**. The
gaps below are small states inside those screens; they can be drawn in the build PRs or a short
rev 7 if the reviewer wants them first.

## 3. What the plan changes in the mockups

These are wording or state changes, not layout changes.

1. **Studio deletes.** 06 shows "Delete unused script OldTutorial.lua from Studio place" from the
   Reviewer with Approve always enabled. The plan keeps deletes in Approvals (Owner tier while
   strict) and allows Approve always for Studio-place deletes only, as the SPEC says. The row
   should come from the agent that proposed it; the Reviewer only reviews.
2. **Player messages.** 06 enables Approve always on the "Welcome back" message. The plan disables
   it (plan open question 5): player messages are Owner tier and the grant table refuses them.
   The tooltip copy would be "Player messages always need approval."
3. **Reviewer step.** 03's code card shows "Tests passed (4 of 4)". Add one line under it,
   "Reviewed by Reviewer · passed", or "Waiting for review" with Apply disabled, because Apply is
   only offered on `READY` actions while strict.
4. **Over budget.** 06's Type column lists Live game, Money, Player message, Delete. Add a
   **Budget** type ("Raise Brain run #42 budget from 300 to 450 credits"); 05 shows the run as
   "Paused: over budget · waiting for your approval".
5. **Name.** The mockups put Agents in a top nav (Intelligence · Guardian · Economy · Agents),
   while the live app has the #185 Brain page at `/app/[org]/ai`. Section 4 item 1 resolves this.

## 4. Improver's list (luaflow#156 comment 6513305522)

| #   | Item                                 | Design answer                                                                                                                                                                                                                                                                                                            | Mockup                     |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| 1   | One name and one URL for the Brain   | The area is **Agents**; the coordinator is **Brain** and is one Agent in Team. Talking to the Brain is the Brain's Agent chat (03 layout); ⌘J opens it. Retire "Ask shipLua", "Open Brain" and "Assistant" as labels. `/ai`, `/operations`, `/brain`, `/ai/brain` redirect. Needs Thierry's pick (plan open question 1). | 01, 03, 05 (sub-nav)       |
| 2   | Don't block on "Waiting for Studio…" | The Brain chat answers from docs and studio data at once. "Connect Studio" is a checklist row in the right rail that ticks itself when the plugin links. Studio-only cards show "Connect Studio to apply" instead of Apply.                                                                                              | Gap G1                     |
| 3   | Explain the six specialists          | Team rows for the seeded specialists show a status (Idle, Needs data, Running, Found something) as square dot plus text, the one-line `role` ("Watches who comes back after day 1"), and Open chat.                                                                                                                      | 01 (status column), gap G2 |
| 4   | Suggested prompts per specialist     | Under the empty composer in 03: up to three prompts from the specialist's `starter` and studio state (no data yet → "Set up tracking"; retention data → "Why did D1 drop?").                                                                                                                                             | Gap G3                     |
| 5   | Brain → Operations                   | A Brain proposal "Run a weekly Retention check" lands in Approvals as a draft agent or schedule; approving it creates the row in Team.                                                                                                                                                                                   | 06 (new row type), 05      |
| 6   | Simpler connect                      | One copy block with the command, a plugin download per OS, and a "Connected" tick that appears by itself.                                                                                                                                                                                                                | Gap G1 (same checklist)    |
| 7   | Confirm-email banner                 | Dismissible, or one row in the same setup checklist.                                                                                                                                                                                                                                                                     | Gap G1                     |
| 8   | Library empty state                  | "Plans, docs and runs your Agents make show up here." plus "Ask the Brain" opening a pre-filled first chat.                                                                                                                                                                                                              | Gap G4                     |

## 5. Gaps (not drawn yet)

| ID  | Gap                                                                                                                                      | Where it goes                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| G1  | Setup checklist in the Brain chat rail: connect Studio (command, per-OS download, auto tick), confirm email                              | 03 right rail                                                                         |
| G2  | Specialist states "Needs data" and "Found something" with a one-line reason                                                              | 01 status column                                                                      |
| G3  | Suggested prompts under an empty composer                                                                                                | 03                                                                                    |
| G4  | Library empty state                                                                                                                      | Library page                                                                          |
| G5  | Agent memory: view and edit the agent's `notes` and the game memory it reads (S1 "own memory")                                           | 03 right rail, a "Memory" section                                                     |
| G6  | Action card states: waiting for review, review failed (with verdict), script changed since (hash mismatch), Studio not connected, undone | 03                                                                                    |
| G7  | Brain run states: parked waiting on a thread, over budget, cancelled, failed                                                             | 05                                                                                    |
| G8  | Spawn lineage beyond one list: who made which temporary Agent, level n of max                                                            | 05 (the Temporary Agents list already shows "level 2 of 2"; a tree may not be needed) |
| G9  | Agent status "Limit reached" (monthly credit limit)                                                                                      | 01, 07                                                                                |
| G10 | 390px layouts and the light and Classic themes for every screen                                                                          | All; the mockups are dark 1440 only                                                   |
| G11 | Budget type in Approvals and its tooltip                                                                                                 | 06                                                                                    |

## 6. Copy

Short and plain, as in the mockups. New strings proposed by the plan:

- "Waiting for review" · "Reviewed by Reviewer · passed" · "Review failed: {verdict}"
- "This script changed since. Ask the Agent again."
- "Connect Studio to apply"
- "Paused: over budget. Waiting for your approval."
- "Limit reached for this month"
- "Player messages always need approval."
- "Plans, docs and runs your Agents make show up here."

## 7. Not verified

- The mockups were checked by the Design Reviewer at 1440 in dark only.
- Studio test runs, Team Create behaviour and the Studio sessions API are unverified or unbuilt
  (plan sections 4 and 7); cards that depend on them may change.
- Model names and credit rates are from `packages/billing/src/pricing.ts` at rev 5 of the SPEC and
  can change with the roster.
