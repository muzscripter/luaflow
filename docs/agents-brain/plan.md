# Agents tab + Brain: build plan

Status: planning record. The Agents tab MVP shipped in #209 (`/agents`, D7 naming, `/brain` redirects); later stages here are still proposals. Where this differs from the code, the code is what ships.

Sources: luaflow#156 comments 6513106023 (spec), 6513299038 (approval model and deliverables),
6513305522 (Improver's ranked list), 6512219566 (Studio sessions API for plugin 0.9.0). Mockups
and the approved design spec: [`design/SPEC.md`](design/SPEC.md), indexed in
[`design.md`](design.md). Research: `research.md` (added separately).

Base: `origin/ops-combined` at `ab62b03`. Two open PRs this plan builds on, read from their
branches and **not merged** when this was written:

- #179 `approvals-inbox` (`c2c8e38`): `packages/policy/src/risk.ts`, `packages/work/src/approvals.ts`,
  `packages/contracts/src/approvals.ts`, `apps/api/src/modules/mcp/approvals.controller.ts`.
- #185 `cleanup-brain-page` (`79d1910`): `apps/web/lib/brain-tabs.ts`, `apps/web/app/app/[org]/ai/page.tsx`.

If either changes before merge, the matching sections below need a re-read. "Unverified" marks
anything not checked against code, doc 06 or official docs.

## 1. What exists today (and what we reuse)

| Piece                     | Where                                                                                                                              | What it does now                                                                                                                                                                                                                                                                                                                                                                                           | Reuse                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Agents                    | `packages/agents/src/agents.service.ts`, `Agent` model                                                                             | Named agents with `template` (`STUDIO_WATCHER`, `RELEASE_GUARD`, `AUDIT_ON_UPLOAD`, `CUSTOM`), `instructions`, `reads[]` (tool allow-list), `canPropose`, `schedule` (`NONE/HOURLY/DAILY/WEEKLY`), `enabled`. `create()` checks `agent.manage`, plus `task.write` when `canPropose` ("an agent cannot be handed a power its creator does not have"), and a per-studio cap (`maxAgentsPerOrg`, default 20). | Extend the model; keep the creator-power rule for spawning.                                                   |
| Runs and steps            | `AgentRun`, `AgentRunStep`, `executeRun()`, `runner.ts`                                                                            | One run = one loop on the Messages API (ADR-0006). Every tool call is gated by `authorize()` with `actor: {type:'agent', agentRunId, onBehalfOfUserId}`. Steps are persisted (ids and counts only). Caps: `DEFAULT_CAPS = {maxToolCalls:12, maxModelSteps:8, maxProposals:4}`. Per-day run cap `maxRunsPerDay` (default 100). Denied tool calls write `agent_tool.denied` audit rows.                      | The step loop stays the engine for every agent, Brain included. Add lineage and budget fields.                |
| Schedules                 | `packages/agents/src/schedules.ts`, `runDueSchedules()` called from the worker sweep (`apps/worker/src/main.ts`)                   | Interval schedules, replica-safe buckets.                                                                                                                                                                                                                                                                                                                                                                  | Brain uses `DAILY` (the 24h default).                                                                         |
| Scheduled list            | `packages/library/src/library.service.ts` `scheduled()`                                                                            | Lists scheduled agents with `nextRunAt`, paused last.                                                                                                                                                                                                                                                                                                                                                      | Feeds the Team list schedule column and the Brain schedule switch.                                            |
| Chat sessions             | `Conversation`, `ConversationMessage`, `ConversationCheckpoint`; `startConversation/sendMessage/restoreCheckpoint`                 | Server-saved, per member, with notes, compaction, model and thinking effort, checkpoints and rewind.                                                                                                                                                                                                                                                                                                       | Per-agent chat = a `Conversation` with an `agentId`. Checkpoints already model "go back one step" for chat.   |
| Studio sessions (planned) | #156 comment 6512219566                                                                                                            | `POST /v1/studio/sessions`, `GET /v1/studio/sessions/:id/events?after=n` (long-poll, about 10s), shared by plugin and CLI.                                                                                                                                                                                                                                                                                 | The channel that carries Studio diffs to the plugin and results back. Not built yet; this plan depends on it. |
| Studio undo               | `apps/studio-plugin/src/Changes.luau:333`, `ShipLua.server.luau:668`                                                               | Each applied change is wrapped in `ChangeHistoryService:TryBeginRecording`.                                                                                                                                                                                                                                                                                                                                | One recording per applied action = one Ctrl+Z.                                                                |
| Proposals                 | `TaskDraft` model; `POST orgs/:orgId/task-drafts/:draftId/accept` and `.../dismiss` (`apps/api/src/modules/mcp/mcp.controller.ts`) | Kinds `TASK`, `TASK_UPDATE`, `RELEASE_PLAN`, `EVENT_PLAN`: what agents propose for a person.                                                                                                                                                                                                                                                                                                               | The record behind every Owner-tier request (new kind, section 2.4).                                           |
| Approvals inbox (#179)    | `packages/work/src/approvals.ts`, `GET orgs/:orgId/approvals`, `GET .../approvals/:draftId/trail`                                  | One list of drafts with `requires` (policy actions) and `risk` (`write` or `approval`). `mayAutoAccept()` never auto-accepts `approval` risk.                                                                                                                                                                                                                                                              | The Owner tier. Approve / Approve always / Deny sit here.                                                     |
| Risk classes (#179)       | `packages/policy/src/risk.ts`                                                                                                      | Every `Action` is `read`, `write` or `approval`. `authorize()` now denies `approval` actions to any non-user actor (`actor_not_human`). `packages/mcp/src/tool-risk.test.ts` asserts no agent tool needs an `approval` action.                                                                                                                                                                             | The base of the three tiers.                                                                                  |
| "Always allow"            | `PlanSettingsSchema.autoAccept` (`packages/contracts/src/agents.ts:349`), `work.service.ts` `autoAccept()`                         | Per-member switch that accepts `write`-risk plans at once.                                                                                                                                                                                                                                                                                                                                                 | Replaced by scoped grants (section 4) for agent actions; the member switch stays for chat plans.              |
| Credits                   | `packages/billing/src/credits.ts` (`CreditLedger`), `pricing.ts`                                                                   | `reserve` / `settle` / `release` per `(orgId, purpose, refId)`. `HOLD_CREDITS.agent_run = 60`, `conversation = 40`. `MIN_START_CREDITS = 5`. Markup default 1.5. `spentThisPeriod()`, `sweepExpiredHolds()`.                                                                                                                                                                                               | Every agent run keeps its own reservation. The run budget is a cap on top (section 5).                        |
| Plan terms                | `packages/billing/src/ai-access.ts`                                                                                                | `AiPlanTerms {monthlyCredits, cliChat, setupCredits, hardSpendCap}` per plan, overridable with `AI_PLAN_TERMS`. Monthly credits 200 / 1,000 / 3,000 / 8,000 (`catalog.ts`).                                                                                                                                                                                                                                | Add the agent caps here so they share the override path.                                                      |
| Brain page (#185)         | `apps/web/lib/brain-tabs.ts`, `/app/[org]/ai`                                                                                      | One page with tabs Ask, Specialists, Runs, Monitoring, Approvals, Library; `/operations` redirects into it.                                                                                                                                                                                                                                                                                                | The page this work grows into (section 9, Improver item 1).                                                   |
| Specialists               | `apps/web/components/ops/specialist-toolkits.ts`, `orchestrator-strip.tsx`                                                         | Six web-side toolkits (Retention, Monetization, LiveOps, Growth, Experiments, Realtime), each a closed list of read tools and a starter prompt. They are lanes of one Brain run, not separate agents.                                                                                                                                                                                                      | Become seeded Agent rows (`kind: SPECIALIST`) with the same tool lists.                                       |
| Game memory               | `GameMemory` model, `memory.forPrompt()`                                                                                           | Per-game notes the AI suggests and a member keeps.                                                                                                                                                                                                                                                                                                                                                         | Shared memory for all agents on a game; per-agent memory is new (section 2).                                  |

Note on the target schema: `docs/architecture/schema.target.prisma` already sketches an `Approval`
model (`agentRunId`, `subject`, `summary`, `diffKey`, `requiredRole`, `expiresAt`). This plan keeps
#179's draft-based inbox for phase 1 and moves `Approval` to live only if drafts stop fitting (open
question 3).

## 2. Data model

Prisma sketches, in the style of `packages/db/prisma/schema.prisma`. Every table has `orgId`,
`@@unique([orgId, id])`, composite FKs `(orgId, parentId)` to its parents, RLS through
`withTenant`, UUIDv7 ids and `timestamptz` columns (CLAUDE.md rule 1). Names are proposals.

### 2.1 Agent (extend)

```prisma
enum AgentKind {
  BRAIN       // exactly one per studio, created on first use
  SPECIALIST  // the six seeded teammates
  CUSTOM      // made by a member
  TEMPORARY   // spawned by a run; never in the Team list (SPEC decision)
}

model Agent {
  // existing: id, orgId, name, template, projectId, instructions, reads, canPropose,
  //           schedule, enabled, createdById, lastRunAt, createdAt, updatedAt
  kind              AgentKind @default(CUSTOM)
  role              String    @db.VarChar(200)          // one line shown in the Team list
  /// Write-class tools on top of `reads`: "studio.diff", "studio.test", "funnel.draft", ...
  writes            String[]  @default([])
  model             String?   @db.VarChar(64)           // null = server default; checked by checkModel()
  monthlyCreditLimit Int?     @map("monthly_credit_limit")
  /// Per-agent memory, like Conversation.notes; shown to and editable by members.
  notes             String?   @db.VarChar(2000)
  pausedAt          DateTime? @map("paused_at") @db.Timestamptz(3)
  pausedById        String?   @map("paused_by_id") @db.Uuid
  // lineage for TEMPORARY agents
  spawnedByRunId    String?   @map("spawned_by_run_id") @db.Uuid
  spawnDepth        Int       @default(0) @map("spawn_depth")  // 0 = made by a person
  retiredAt         DateTime? @map("retired_at") @db.Timestamptz(3)

  spawnedByRun AgentRun? @relation("Spawned", fields: [orgId, spawnedByRunId], references: [orgId, id], onDelete: SetNull)
  @@index([orgId, kind, retiredAt])
}
```

`enabled` stays the "On" switch; `pausedAt` records who paused it (the audit row has the rest).
`canPropose` folds into `writes` in a later migration.

### 2.2 AgentRun (extend): lineage, depth, budget, stage

```prisma
enum BrainStage { PLAN DELEGATE REVIEW AWAITING_APPROVAL DONE }

model AgentRun {
  // existing fields unchanged
  /// The run that handed this one its task; null for a root run.
  parentRunId   String?     @map("parent_run_id") @db.Uuid
  /// The Brain run (or other root) at the top; equals id for a root run.
  rootRunId     String?     @map("root_run_id") @db.Uuid
  depth         Int         @default(0)
  /// Credits this run and all its descendants may spend; set on root runs.
  budgetCredits Int?        @map("budget_credits")
  /// Settled credits of this run alone (sum of descendants is computed).
  spentCredits  Int         @default(0) @map("spent_credits")
  stage         BrainStage? // Brain root runs only
  goal          String?     @db.VarChar(1000)
  plan          Json?       // [{step, agentId, task}] as the Brain wrote it; data, not instructions
  threadId      String?     @map("thread_id") @db.Uuid  // the hand-off this run answers

  parentRun AgentRun?  @relation("Lineage", fields: [orgId, parentRunId], references: [orgId, id], onDelete: Cascade)
  children  AgentRun[] @relation("Lineage")
  @@index([orgId, rootRunId])
}
```

Depth is set by the server from the parent (`parent.depth + 1`), never by the model.

### 2.3 Threads between agents

Agent-to-agent threads are not `Conversation` rows: a `Conversation` belongs to one member
(`userId`, "only they see"), while a thread is studio-wide inside a run.

```prisma
enum ThreadState { OPEN WAITING DONE FAILED CANCELLED }

model AgentThread {
  id             String      @id @db.Uuid
  orgId          String      @map("org_id") @db.Uuid
  rootRunId      String      @map("root_run_id") @db.Uuid
  parentThreadId String?     @map("parent_thread_id") @db.Uuid  // hand-off chips link here
  fromAgentId    String      @map("from_agent_id") @db.Uuid
  toAgentId      String      @map("to_agent_id") @db.Uuid
  task           String      @db.VarChar(1000)
  budgetCredits  Int         @map("budget_credits")
  state          ThreadState @default(OPEN)
  resultSummary  String?     @map("result_summary") @db.VarChar(2000)
  createdAt      DateTime    @default(now()) @map("created_at") @db.Timestamptz(3)
  finishedAt     DateTime?   @map("finished_at") @db.Timestamptz(3)

  @@unique([orgId, id])
  @@index([orgId, rootRunId, createdAt])
  @@map("agent_threads")
}

model AgentThreadMessage {
  id         String   @id @db.Uuid
  orgId      String   @map("org_id") @db.Uuid
  threadId   String   @map("thread_id") @db.Uuid
  fromAgentId String  @map("from_agent_id") @db.Uuid
  text       String   @db.VarChar(8000)
  runId      String?  @map("run_id") @db.Uuid   // the run that wrote it
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz(3)

  thread AgentThread @relation(fields: [orgId, threadId], references: [orgId, id], onDelete: Cascade)
  @@index([threadId, createdAt])
  @@map("agent_thread_messages")
}
```

A member's chat with one agent reuses `Conversation`: add `agentId String? @db.Uuid` (composite
FK to `Agent`). The existing per-member privacy stays.

### 2.4 Actions (the cards with diffs)

```prisma
enum AgentActionKind { STUDIO_DIFF STUDIO_TEST STUDIO_DELETE TOOL_RUN FUNNEL EXPERIMENT LIVEOPS MONEY PLAYER_MESSAGE PUBLISH BUDGET }
enum ActionTier      { AUTO REVIEWER OWNER }
enum ActionStatus    { PROPOSED IN_REVIEW REVIEW_FAILED AWAITING_OWNER READY APPLIED REJECTED UNDONE EXPIRED FAILED }

model AgentAction {
  id            String          @id @db.Uuid
  orgId         String          @map("org_id") @db.Uuid
  runId         String          @map("run_id") @db.Uuid
  agentId       String          @map("agent_id") @db.Uuid
  projectId     String?         @map("project_id") @db.Uuid
  kind          AgentActionKind
  tier          ActionTier      // computed by policy at creation, never by the model
  status        ActionStatus    @default(PROPOSED)
  summary       String          @db.VarChar(300)
  /// Kind-specific, validated by a contracts schema: {path, unifiedDiff, baseHash} for STUDIO_DIFF.
  payload       Json
  /// What Undo restores: the file's prior source for a diff. Erased after 30 days (sweep).
  undoPayload   Json?           @map("undo_payload")
  reviewerRunId String?         @map("reviewer_run_id") @db.Uuid
  reviewVerdict String?         @map("review_verdict") @db.VarChar(500)
  draftId       String?         @map("draft_id") @db.Uuid    // TaskDraft in the Approvals inbox
  grantId       String?         @map("grant_id") @db.Uuid    // set when "Approve always" passed it
  decidedById   String?         @map("decided_by_id") @db.Uuid
  appliedAt     DateTime?       @map("applied_at") @db.Timestamptz(3)
  undoneAt      DateTime?       @map("undone_at") @db.Timestamptz(3)
  createdAt     DateTime        @default(now()) @map("created_at") @db.Timestamptz(3)

  run AgentRun @relation(fields: [orgId, runId], references: [orgId, id], onDelete: Cascade)
  @@unique([orgId, id])
  @@index([orgId, status, createdAt])
  @@index([orgId, agentId, createdAt])
  @@map("agent_actions")
}
```

Approvals linkage: an Owner-tier action creates a `TaskDraft` of a new kind `AGENT_ACTION`
(`payload = {actionId}`), so #179's inbox, trail and keyboard flow work unchanged.
`draftEffects()` in `packages/work/src/approvals.ts` gets a branch that returns the action's
policy actions, so `risk` reads `approval` and `mayAutoAccept()` stays false for it.

### 2.5 Grants ("Approve always")

```prisma
model AgentGrant {
  id          String          @id @db.Uuid
  orgId       String          @map("org_id") @db.Uuid
  agentId     String          @map("agent_id") @db.Uuid
  kind        AgentActionKind
  projectId   String          @map("project_id") @db.Uuid   // "this game"
  grantedById String          @map("granted_by_id") @db.Uuid
  expiresAt   DateTime        @map("expires_at") @db.Timestamptz(3)  // +30 days (SPEC)
  revokedAt   DateTime?       @map("revoked_at") @db.Timestamptz(3)
  createdAt   DateTime        @default(now()) @map("created_at") @db.Timestamptz(3)

  @@unique([orgId, id])
  @@index([orgId, agentId, kind, projectId])
  @@map("agent_grants")
}
```

A DB check constraint (hand-written SQL in the migration) refuses `kind IN ('MONEY','PUBLISH','LIVEOPS','BUDGET','PLAYER_MESSAGE')`,
so no code path can store "always" for live-game, money or player actions.

### 2.6 Studio switches

```prisma
model AgentSettings {           // one row per studio
  orgId            String    @id @map("org_id") @db.Uuid
  brainEnabled     Boolean   @default(false) @map("brain_enabled")   // opt-in (open question 6)
  brainSchedule    AgentSchedule @default(DAILY) @map("brain_schedule")
  runBudgetCredits Int?      @map("run_budget_credits")   // null = plan default, capped by plan
  stoppedAt        DateTime? @map("stopped_at") @db.Timestamptz(3)  // master off switch
  stoppedById      String?   @map("stopped_by_id") @db.Uuid
  updatedAt        DateTime  @updatedAt @map("updated_at") @db.Timestamptz(3)
  @@map("agent_settings")
}
```

### 2.7 Audit

All rows go through `AuditLogService.record(..., tx)` in the same transaction (rule 6). New
actions: `agent.spawned`, `agent.retired`, `agent.kept`, `agent.paused`, `agent.resumed`,
`agents.stopped`, `agents.resumed`, `brain.settings_changed`, `agent_action.proposed`,
`agent_action.reviewed`, `agent_action.applied`, `agent_action.undone`, `agent_action.rejected`,
`agent_grant.created`, `agent_grant.revoked`, `agent_budget.raise_requested`,
`agent_budget.raised`. Metadata is ids, kinds and counts only (no diff text, no prompts), like
the existing `agent.created` row.

## 3. Permissions and risk tiers

Three tiers, computed in code from the policy risk of #179 plus the action kind. The model never
picks its tier.

| Tier         | Who passes it                       | Covers                                                                                                                                                                               | Policy risk (#179)                                                                                                             |
| ------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| **Auto**     | runs by itself                      | Read game, analytics, docs, memory; draft code (diff stored, not applied); run tests in the Studio sandbox; message another agent within budget.                                     | `read`, plus sandbox-only kinds (`STUDIO_TEST`, `TOOL_RUN` of read tools)                                                      |
| **Reviewer** | a Reviewer agent's pass, then Apply | Studio code diffs, funnel drafts, A/B test setup drafts, segments.                                                                                                                   | `write` (`experiment.manage`, `segment.manage`, `task.write`, new `studio.place.edit`)                                         |
| **Owner**    | a person, in Approvals              | Publish, prices and Robux, player messages, deletes (Studio-place deletes too, while strict), launching an experiment, remote config publish, LiveOps going live, going over budget. | `approval` (`experiment.launch`, `remote_config.publish`, `campaign.manage`, new `studio.place.publish`, `agent.budget.raise`) |

Rules:

1. `authorize()` stays the only decision point (rule 2). Add a pure `tierOf(kind, action)` next to
   `riskOf()` in `packages/policy/src/risk.ts`, with a unit test that every `approval` action maps
   to `OWNER`.
2. New policy actions, each with a risk entry so the `satisfies Record<Action, ActionRisk>` check
   forces a decision: `agent.spawn` (`write`; Brain only by default), `agent.message` (`write`),
   `studio.place.edit` (`write`), `studio.place.publish` (`approval`), `agent.budget.raise`
   (`approval`), `agents.stop` (`write`, any `agent.manage` role; agents may not call it).
3. `agent.manage` is `approval` in #179, so agents can never create teammates. Spawning is the
   separate `agent.spawn`: TEMPORARY only, tools a subset of the spawning agent's tools
   (the creator-power rule in `create()`), inside the plan caps. "Keep as teammate" is a person
   with `agent.manage`.
4. A Reviewer agent is an ordinary agent with `kind: SPECIALIST`, template `REVIEWER`, read tools
   only plus one `review_action` tool that writes a verdict. It cannot pass the Owner tier: that is
   `approval` risk, and `authorize()` denies non-user actors (`actor_not_human`). It cannot review
   its own run's actions (checked by `runId` lineage).
5. **Start strict** (phase 1): Reviewer-tier actions need the reviewer's pass **and** a person's
   Apply. Apply on a Studio diff only edits the open Studio place (SPEC decision: no approval,
   one-step Undo). Loosening later, per studio: "Reviewer pass applies Studio diffs by itself",
   off by default and owner-only to turn on.
6. Approve / Approve always / Deny: Approve decides one draft (existing
   `task-drafts/:draftId/accept`). Deny is `dismiss`. Approve always also writes an `AgentGrant`
   (agent + kind + game, 30 days). Grants only skip the **person** step for Reviewer-tier kinds
   and for `STUDIO_DELETE` (Owner tier while strict, but Studio-only and undoable; SPEC enables
   it). They never cover any other Owner-tier kind (DB check, section 2.5).
7. Self-approval: `authorizeApproval()` denies `agent.approval.decide.production` when
   `requestedByUserId` is the deciding user. Agent runs act `onBehalfOfUserId` the member who
   created the agent, so in a one-owner studio nobody could approve a production request. Proposal:
   for agent-originated drafts, pass `requestedByUserId` only when a person asked for the action
   in chat; scheduled and Brain-originated requests count as the agent's. Needs Overseer review
   (open question 4).
8. Purchases: the plugin rule "purchase-related code always waits for a person" (CLAUDE.md) maps
   to `MONEY`, always Owner tier, even for a diff that only touches the Studio place.
9. The master off switch and a per-agent pause are checked at three points: before a run is
   queued (`scheduleRun`), at each step of `runAgentLoop` (between steps), and before Apply.
   Approvals still work while stopped (SPEC 08b).

## 4. API

All routes live under `/v1`, behind the global `SessionGuard`, CSRF and Origin checks; every
handler resolves a verified `MembershipContext` and filters by `orgId`; non-members get **404**
(rule 1). Bodies are `.strict()` zod schemas in `@luaflow/contracts`. Each new route gets a
cross-tenant e2e case in `apps/api/test/`.

Existing, kept (`apps/api/src/modules/agents/agents.controller.ts`): `GET/POST orgs/:orgId/agents`,
`GET/PATCH/DELETE orgs/:orgId/agents/:agentId`, `POST .../agents/:agentId/runs`,
`GET/POST orgs/:orgId/agent-runs`, `GET .../agent-runs/:runId`, conversations and checkpoints,
`GET orgs/:orgId/ai/models`.

New:

| Route                                                                      | Action checked                         | Notes                                                                |
| -------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------- |
| `GET orgs/:orgId/agents/settings` / `PATCH`                                | `agent.read` / `agent.manage`          | Brain on/off, schedule, run budget (capped by plan).                 |
| `POST orgs/:orgId/agents/stop` / `POST .../agents/resume`                  | `agents.stop` / `agent.manage`         | Master switch. Stop also cancels queued runs.                        |
| `POST orgs/:orgId/agents/:agentId/pause` / `resume`                        | `agent.manage`                         | Sets `enabled` and `pausedAt`.                                       |
| `POST orgs/:orgId/agents/:agentId/keep`                                    | `agent.manage`                         | TEMPORARY → CUSTOM; counts against max agents.                       |
| `GET orgs/:orgId/agents/:agentId/activity?before=`                         | `agent.read`                           | Runs, actions and thread messages for the right rail.                |
| `POST orgs/:orgId/brain/runs` `{goal?, projectId?}`                        | `agent.run.create`                     | Run now. Returns the cost hint (section 5).                          |
| `GET orgs/:orgId/brain/runs/:runId`                                        | `agent.read`                           | Stage, plan, budget, child runs, temporary agents, threads, actions. |
| `POST orgs/:orgId/brain/runs/:runId/cancel`                                | `agent.run.create`                     | Releases holds of unfinished children.                               |
| `GET orgs/:orgId/agent-threads?runId=` / `GET .../agent-threads/:threadId` | `agent.read`                           |                                                                      |
| `GET orgs/:orgId/agent-actions/:actionId`                                  | `agent.read`                           | Full diff.                                                           |
| `POST orgs/:orgId/agent-actions/:actionId/apply` / `reject` / `undo`       | `studio.place.edit`                    | Apply only for `READY` Reviewer/Auto kinds; human actor only.        |
| `POST orgs/:orgId/agent-actions/:actionId/request-approval`                | `agent.run.create`                     | Creates the `AGENT_ACTION` draft.                                    |
| `POST orgs/:orgId/task-drafts/:draftId/accept` `{always?: true}`           | as today + `agent.manage` for `always` | Approve always = accept + grant.                                     |
| `GET orgs/:orgId/agent-grants` / `DELETE .../agent-grants/:grantId`        | `agent.read` / `agent.manage`          | Settings › Permissions (mockup 09).                                  |
| `GET orgs/:orgId/agents/spend?days=14`                                     | `billing.read`                         | KPIs, per-agent use against limit, daily bars.                       |

Studio channel (depends on the plugin 0.9.0 sessions work in #156, not built): agent actions for
the Studio place are queued as events on the member's Studio session
(`GET /v1/studio/sessions/:id/events?after=n`, `lfs_` token). The plugin applies inside one
`ChangeHistoryService` recording and reports
`POST /v1/studio/sessions/:id/actions/:actionId/result {applied|failed, afterHash}`. A Studio token
may only touch actions of its own org and member.

## 5. Budgets and caps

Per-plan caps go into `AiPlanTerms` (`packages/billing/src/ai-access.ts`) so `AI_PLAN_TERMS`
overrides them like the other terms. Values are **examples** for review (the SPEC uses 8 agents,
depth 2, 300 credits):

| Plan       | Monthly credits (`catalog.ts`) | `maxAgents` (teammates) | `maxSpawnDepth` | `maxTempAgentsPerRun` | `runBudgetCredits` default / max |
| ---------- | ------------------------------ | ----------------------- | --------------- | --------------------- | -------------------------------- |
| FREE       | 200                            | 2 + Brain               | 1               | 1                     | 50 / 100                         |
| CREATOR    | 1,000                          | 8                       | 2               | 3                     | 300 / 600                        |
| STUDIO     | 3,000                          | 20                      | 2               | 5                     | 300 / 1,500                      |
| STUDIO_PRO | 8,000                          | 50                      | 3               | 8                     | 600 / 3,000                      |

How it works with the ledger:

1. Each run keeps its own reservation (`purpose: 'agent_run'`, `refId: runId`, hold 60 credits,
   `MIN_START_CREDITS` check), so `settle` and `sweepExpiredHolds` work unchanged.
2. Before reserving a child run, the service locks the root run row and checks
   `spent(root tree) + held(root tree) + HOLD_CREDITS.agent_run <= root.budgetCredits`. Settled
   credits are copied to `AgentRun.spentCredits` in the `settle` transaction. Unverified: whether
   a 60-credit hold per child is too coarse for small budgets; a per-run hold of
   `min(60, budget left)` may be needed (`reserve` already clamps to the balance).
3. Per-agent monthly limit: sum of `spentCredits` of that agent's runs this period; a run that
   would pass it is not queued and the agent shows "Limit reached".
4. Over budget: the run stops at the next step, its stage stays `DELEGATE`/`REVIEW`, and an Owner
   draft `BUDGET` ("Raise run #42 budget from 300 to 450 credits") goes to Approvals. Approving it
   raises `budgetCredits` (capped by plan max) and resumes.
5. `hardSpendCap` and the studio balance stay the final ceilings; the Brain cannot raise them.
6. Cost hint on Run now ("≈90 of 300 credits"): the median of the last 5 Brain runs' spend, or
   the plan default divided by 3 when there is no history. Marked as an estimate in the UI.
7. Existing caps stay: `maxRunsPerDay` counts every run, children included; `DEFAULT_CAPS` apply per
   run. Unverified: whether 100 runs a day is enough for a Brain run that fans out.

## 6. The Brain loop

The Brain is an `Agent` with `kind: BRAIN`, schedule `DAILY` by default and `writes: ['agent.spawn',
'agent.message']`. One cycle is one root `AgentRun` with `stage`:

1. **Plan.** Reads studio data (same read tools as today), game memory, open findings, the last
   run's result. Writes `plan` (max 5 steps). Cites sources as today (`citations.ts`).
2. **Delegate.** For each step: `message_agent` to an existing teammate, or `spawn_agent`
   (TEMPORARY, a subset of its own tools, inside caps). Each hand-off creates an `AgentThread` and
   a child `AgentRun` queued through `AgentScheduler.scheduleRun` (BullMQ, job state in
   `job_runs`, ADR-0004). The Brain run then **parks** (status stays `RUNNING`, no model calls) and
   is re-queued when a thread finishes. Unverified: the job system has no "wait for children"
   today; parking needs a new job state or a re-enqueue on child finish.
3. **Review.** Every Reviewer-tier action from children goes to a Reviewer agent run. A failed
   review returns to the author once; a second fail drops the action with the verdict shown.
4. **Approve.** Owner-tier actions become drafts. The run ends `AWAITING_APPROVAL` with a short
   summary, and `DONE` once nothing is waiting. Temporary agents retire at `DONE`.

Off switches: `AgentSettings.brainEnabled` (the "Brain runs every 24h" switch), per-agent pause,
and the master stop. `runDueSchedules()` skips paused agents and stopped studios.

Untrusted input (rule 8): agent messages, tool output, Roblox data and plans are data. A child's
reply cannot change the Brain's tools, caps or tier; the server builds those from rows, not text.

## 7. Sandbox, diffs and one-step Undo

- **Sandbox = the open Studio place**, through the plugin. Nothing is published; publishing is
  `studio.place.publish` (Owner tier). Unverified: in Team Create, a Studio edit is visible to
  collaborators right away (still not to players).
- **Diffs**: `STUDIO_DIFF` stores `{path, unifiedDiff, baseHash}`. Apply refuses when the script's
  current hash differs from `baseHash` ("This script changed since. Ask the agent again.").
- **Tests**: `STUDIO_TEST` runs through the Studio bridge. Unverified: which playtest and log tools
  the built-in Studio MCP exposes and whether our plugin can run tests headless (see `research.md`).
- **Undo**: each Apply is one `TryBeginRecording` (as `Changes.luau` does now), so Ctrl+Z works
  right after. The Undo button does not rely on ChangeHistory, because the member may have made
  edits since: it re-applies `undoPayload` (the prior source) after the same hash check, and
  records `agent_action.undone`. One step only: the newest applied action per script.

## 8. Phases and small PRs

Each PR is small, keeps old routes working, and passes the CI list in the brief.

**Phase 0: one Brain place (Improver 1, 2, 3, 7, 8). Web only, no schema.**

1. Route: pick the name and URL (open question 1). Redirect `/brain`, `/ai/brain` and the old tab
   names to it, extending `operationsTarget()` and `ALIASES` in `brain-tabs.ts`. Rename ⌘J, "Ask
   shipLua", "Assistant" and "Open Brain" labels to the one name.
2. First screen does not wait for Studio: Ask answers from docs and studio data; "Connect Studio"
   becomes a checklist step that clears itself when `GET studio/me` reports a link.
3. Specialists strip: state per specialist (idle, needs data, running, found something) derived
   from runs and data checks, one line on what it watches, and a link.
4. Confirm-email banner: dismissible, or one checklist item. Library empty state with a link to a
   pre-filled first chat.

**Phase 1: teammates and actions (strict).**

5. Policy: `tierOf()`, new actions with risk entries, tests (incl. `tool-risk.test.ts`). Needs #179
   merged.
6. Schema: `Agent` fields, `AgentAction`, `AgentSettings`, `Conversation.agentId`, migration with
   check constraints. Seed the Brain and six specialists per studio on first open.
7. Service: agents CRUD with the new fields; pause/resume; master stop; checks in `scheduleRun`
   and between loop steps. Audit rows. Cross-tenant e2e.
8. Per-agent chat on `Conversation.agentId`; suggested prompts per specialist that change with
   studio state (Improver 4).
9. Actions: `propose_studio_diff` tool (stores, never applies), action routes, apply/reject/undo
   with hash checks.
10. Studio channel: action events on the Studio session stream and the result route. Depends on
    the plugin 0.9.0 sessions PR.
11. Owner tier: `AGENT_ACTION` drafts in the #179 inbox; `draftEffects()` branch; trail rows.
12. Web: Team (01/01b), New Agent (02–02c), Agent chat with action cards (03), Pause and stop
    (08–08c). One PR per screen.

**Phase 2: the Brain team.**

13. Schema: `AgentRun` lineage/budget/stage, `AgentThread`, `AgentThreadMessage`.
14. `message_agent` and `spawn_agent` tools with caps from `AiPlanTerms`; depth from the parent.
15. Brain loop stages with parking and re-queue; Reviewer agent and `review_action`.
16. Budgets: tree check before each child, over-budget draft, cost hint.
17. Connect the Brain to Operations (Improver 5): a Brain proposal "make a weekly Retention check"
    becomes a draft agent or schedule in Approvals.
18. Web: Brain run (05), Threads (04), Spend (07).

**Phase 3: loosen with trust.**

19. `AgentGrant` and Approve always (06, 09); revoke with undo toast.
20. Optional per-studio "reviewer pass applies Studio diffs by itself", off by default.
21. Simpler connect (Improver 6): one copyable command, plugin download per OS, auto-confirm.

Order inside phases follows dependencies; phase 0 can ship now and in parallel.

## 9. Improver list, mapped

| #   | Item (ranked)                                       | Where                              |
| --- | --------------------------------------------------- | ---------------------------------- |
| 1   | Brain as one named place; `/brain`, `/ai/brain` 404 | PR 1; open question 1              |
| 2   | Don't block on "Waiting for Studio…"                | PR 2                               |
| 3   | Explain the six specialists, with states            | PR 3; seeded agents in PR 6        |
| 4   | State-aware suggested prompts per specialist        | PR 8                               |
| 5   | Brain → Operations: proposals become drafts/runs    | PR 17                              |
| 6   | Simpler connect                                     | PR 21 (can move earlier; web only) |
| 7   | Dismissible confirm-email banner                    | PR 4                               |
| 8   | Library empty state with a first chat               | PR 4                               |

## 10. Open questions

1. **Name and URL.** The SPEC calls the area **Agents** (sub-nav Team · Brain · Threads · Approvals
   · Spend · Pause and stop) with Brain as one Agent; #185 just made `/app/[org]/ai` the "Brain
   page" with tabs Ask · Specialists · Runs · Monitoring · Approvals · Library. Proposal: one area
   `/app/[org]/agents`, Brain at `/app/[org]/agents/brain`, chat with the Brain = the Brain's agent
   chat (⌘J); `/ai`, `/operations`, `/brain`, `/ai/brain` redirect. Thierry to choose.
2. Plan caps and run budgets in section 5 are examples. Which values per plan?
3. Keep Owner approvals on `TaskDraft` (#179) or move the target-schema `Approval` model live?
4. Self-approval in one-owner studios (section 3, rule 7).
5. The SPEC enables Approve always for **player messages**. Player messages touch players, so they
   are Owner tier here and the policy denies agents any `approval` action; this plan disables
   Approve always for them in phase 3. Confirm, or define a narrower "message templates" grant.
6. Brain on by default for new studios, or opt-in? Opt-in is the strict start; a daily run on Free
   (200 credits) would use a large share of the month.
7. Model per agent: the roster (`model-roster.ts`) is server-wide. Limit expensive models per plan?
8. How long to keep `undoPayload` (proposed 30 days) and diff payloads (they hold game source).
9. Studio sessions API shape is from #156 and not built; the Studio channel in section 4 follows
   whatever that PR lands.
