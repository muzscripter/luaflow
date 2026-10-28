# Brain unification plan

**Status:** approved direction (Thierry). Docs-only; no runtime code in this PR.  
**Base:** `ops-combined`. **Merge owner:** Mika (no self-merge).  
**Standing rules:** [DESIGN.md](../DESIGN.md) tokens; **Brain / Coordinator / toolkits** terminology everywhere; dashboard progressive disclosure around the **six questions** (below); never invent homepage hero/copy — flag any new marketing copy for Thierry.

**Related:** [AI GameOps roadmap](./ai-gameops-roadmap.md) (Director / daily summary / BrainEntry — planned), [AI cost and speed](./ai-cost-and-speed.md), [ADR-0006](./adr/0006-agent-loop-on-messages-api.md), UI Brain dashboard plan (store `docs/ui-brain-plan.md`, shipped #89/#92/#93). Parallel UX thread: Brain overview UX — owns Overview polish/answer styles; this doc owns consolidation mapping and phased rename, not competing UI PRs.

---

## 1. Decision

Consolidate every hosted AI “agent,” assistant chat, and scheduled AI watcher into **one Brain**:

| Role            | Meaning                                                                                                                                                                                                        | Not                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| **Brain**       | The only reasoning / chat entity. Conversations, one-shot asks, and scheduled investigations all call the same model loop (`agent.run` today).                                                                 | Not a fleet of separate chat personalities.  |
| **Coordinator** | Scheduler / orchestrator for Brain runs: due schedules, monitoring ticks, approval gates, run status, budgets. Shown as **status** (Active / Paused, last / next run, what it monitors), not as a second chat. | Not a second conversational agent.           |
| **Toolkits**    | Deterministic code (and closed MCP tool groups) Brain calls: retention, monetization, LiveOps, growth, experiments, realtime, code review / fix, update planning, funnels, etc.                                | Not unconstrained sub-agents inventing APIs. |

Writes stay propose-only until a person approves (existing draft / approval path). Untrusted tool output stays data, never instructions (CLAUDE.md).

---

## 2. Dashboard six questions

Product surfaces (studio Home, experience Overview, Brain page) answer these, in order — one job per band, real data or honest empty + next action. Align with shipped Overview bands and Brain demo narrative; exact UI copy stays plain-language under DESIGN.md (no homepage hero invent).

1. **How is it doing?** — KPIs / live pulse (delta and percentiles only when data exists).
2. **What changed?** — Primary trend / period compare for the focus metric.
3. **Why · what should we focus on?** — Brain briefing from attention + real deltas (or empty: connect / ask Brain).
4. **What is the Coordinator monitoring?** — Scheduled Brain tasks, Active/Paused, last/next run (status, not chat).
5. **What needs a person?** — Pending approvals, critical findings, blocked work.
6. **What should we do next?** — Recommended actions / drafts Brain proposed; team decides.

Side panels (scheduled LiveOps, experiments, revenue) support questions 4–6; they do not replace the first viewport hierarchy.

---

## 3. Inventory → Brain map

Source of truth for job types: `packages/jobs/src/catalog.ts`. Agent loop: `packages/agents` + ADR-0006. Specialist UI taxonomy (already closed): `apps/web/components/ops/specialist-toolkits.ts`.

### 3.1 Model / chat paths → Brain

| Current                                                                                | Location                           | Maps to                                                                     |
| -------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------- |
| Conversations + messages                                                               | `packages/agents`, `/app/[org]/ai` | **Brain chat** (primary)                                                    |
| `agent.run` MANUAL / QUESTION                                                          | `AgentsService.runNow` / `ask`     | **Brain run**                                                               |
| Saved `Agent` recipes (`STUDIO_WATCHER`, `RELEASE_GUARD`, `AUDIT_ON_UPLOAD`, `CUSTOM`) | `Agent` model + Operations         | **Coordinator-scheduled Brain tasks** (config + status); not separate chats |
| `agent.run` SCHEDULE via `agents-tick` (5 min)                                         | Worker system queue                | **Coordinator** triggers Brain                                              |
| `AUDIT_UPLOAD` agents                                                                  | Post-audit hook                    | **Coordinator** event → Brain                                               |
| `generateDoc` / Library write                                                          | `POST .../docs/generate`           | Brain conversation aimed at a doc                                           |
| MCP HTTP + agent tokens                                                                | `packages/mcp`                     | External IDE as **Brain client** (same tools); tokens stay Integrations     |
| Answer feedback / ratings                                                              | Chat + admin                       | Quality on Brain answers                                                    |

### 3.2 Toolkits (deterministic or closed AI specialists under Brain)

| Toolkit       | Current code                                                                                                                   | Notes                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| Retention     | Tools: `get_retention`, `get_game_metrics`, `get_period_summary`, `get_playbook_check`; legacy `AssistantTask.RETENTION_IDEAS` | Prefer tools over structured assistant  |
| Monetization  | `get_game_metrics`, `query_analytics`, `get_playbook`, `get_ad_readiness`; legacy `MONETIZATION_REVIEW`                        | Same                                    |
| LiveOps       | `list_events`, `get_event`, `get_update_timing`, `list_releases`, `draft_event_plan`, `draft_update_plan`                      | Update planner timing is deterministic  |
| Growth        | `get_ad_readiness`, `compare_similar_games`, `get_player_feedback`, `get_funnel`                                               | Market compare stays labeled for source |
| Experiments   | `list_experiments`, `get_experiment_results`, `plan_experiment`, `get_experiment_ideas`                                        | Propose-only live assignment            |
| Realtime      | `get_sdk_status`, `list_anomalies`, `query_analytics`, `show_chart` + live CCU UI                                              | Anomaly **detection** is deterministic  |
| Code review   | `review.run` / `AiReview`                                                                                                      | Opt-in after Guardian; sealed scripts   |
| Code fix      | `fix.run` / `FixSuggestion`                                                                                                    | Studio plugin; human applies            |
| Studio / work | Orchestrator tools: briefing, tasks, docs, setup, `draft_*` proposals                                                          | Coordinator surfaces status + approvals |
| Funnels       | `draft_funnel` (rules planner, **no model**)                                                                                   | Deterministic toolkit                   |

**Legacy experience assistant** (`assistant.run`, `AssistantTask` enum, Studio assistant panel): toolkit-shaped prompts **without** the tool loop. Unification: fold tasks into Brain starters + toolkits; keep routes until migration complete; no feature removal.

### 3.3 Coordinator / data jobs (not Brain chat)

| Job / tick                                                   | AI? | Role after unification                                                         |
| ------------------------------------------------------------ | --- | ------------------------------------------------------------------------------ |
| `connections.discover`                                       | No  | Data / integrations                                                            |
| `health.refresh`                                             | No  | Data for Overview / Health                                                     |
| `insights.refresh` (+ hourly tick)                           | No  | Data for Overview / Analytics                                                  |
| `analytics.anomalies` (+ 6 h tick)                           | No  | Deterministic signal → may **wake** Coordinator → optional Brain investigation |
| `sweep` (15 min)                                             | No  | Maintenance                                                                    |
| `market-tick`                                                | No  | Market collector (non-AI)                                                      |
| Guardian audit                                               | No  | Deterministic input to code-review toolkit                                     |
| Playbook / update-timing / funnel rules / `buildSuggestions` | No  | Deterministic toolkit inputs or Brain prefills                                 |

### 3.4 Planned (roadmap) — do not duplicate queues

LiveOps Director, `DailySummary`, `BrainEntry`, release-monitor specialist jobs from [ai-gameops-roadmap.md](./ai-gameops-roadmap.md) must gate LLM work through the **same** Brain `agent.run` path and Coordinator budgets. Deterministic Director checks stay zero-token until a material trigger.

---

## 4. Agent page → Brain page

**Today:** nav + H1 “Agent” at `/app/[org]/ai` (chat + Library tab); Operations at `/operations` (Agents / Scheduled / Runs / Approvals); Settings AI persona (“Usual experience”); redirects from `/library`, `/scheduled`, `/automations`.

**Target:** one **Brain** workspace. Coordinator is a **status strip / Scheduled panel**, not a second chat.

| Area                   | Behavior                                                                                                                                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Status**             | Active / Paused (studio or per scheduled task). Last run, next run (from schedule + `agents-tick` cadence).                                                                                         |
| **Monitors**           | What Coordinator watches (template + allowed toolkits / project scope), plain language.                                                                                                             |
| **Run history + chat** | Same conversation/run list as today; history and live chat in one place. Orchestrator strip shows toolkit lanes from **real** `AgentRunStep`s only.                                                 |
| **Settings**           | Answer modes (tone: Concise / Balanced / Detailed — today’s persona), default game (`project`), default model, thinking effort where supported. Rename “Agent persona” → Brain defaults in UI copy. |
| **Approvals**          | Keep human gate; link from “What needs a person?”.                                                                                                                                                  |
| **Library**            | Remains a Brain tab or linked section; no feature cut.                                                                                                                                              |

**Routes (migration):**

- Prefer `/app/[org]/brain` as canonical; keep `/ai` as permanent redirect (or reverse: rename label first, path later — see phases).
- `/operations` becomes Coordinator + Approvals (or tabs under Brain). Do not delete capabilities.
- Docs `/docs/agents` → Brain docs with redirects; marketing `#brain` keeps approved site copy only (no new homepage hero).

---

## 5. Migration steps (keep data, no removed features)

1. **Docs + terminology** (this PR) — plan, inventory map, phased PRs.
2. **UI labels** — Nav, H1, empty states, Operations copy: Agent → Brain; scheduled agents → Coordinator tasks; specialist groups → toolkits. No schema rename yet.
3. **Route aliases** — Add `/brain` ↔ `/ai` redirects; update deep links (`Ask Brain`, Overview CTAs) gradually; keep old URLs working.
4. **Unify entry points** — Studio assistant tasks and Ask buttons open Brain with toolkit starter prefills (pattern from specialist click-prefill #94). Keep `assistant.run` API until usage is zero / feature-flagged off.
5. **Coordinator surface** — Elevate Active/Paused, last/next, monitors on Brain page from existing `Agent` + schedule fields; Operations Scheduled panel remains or embeds.
6. **Meters** — Keep `conversation` / `agent_run` / `assistant_run` / `ai_review` / `ai_fix` purposes; optionally alias display names to Brain / toolkit without breaking ledger rows.
7. **Schema** — Additive only when needed (`BrainEntry`, Director settings per roadmap). Do **not** drop `Agent`, `Conversation`, `AssistantRun`, or job types in early phases. Rename columns only with dual-read if ever required.
8. **External MCP** — Same tools; docs say “Brain tools.” Tokens unchanged.
9. **Homepage / marketing** — No invented hero or feature copy. Flag proposed strings for Thierry. Existing Brain demo section may keep current approved steps until Thierry revises.
10. **Verify** — Cross-tenant e2e unchanged; credit holds still server-enforced; Playwright screenshots on every UI PR (desktop + mobile).

Rollback: redirects and labels are reversible; do not delete assistant/agent tables or job handlers until a later explicit deprecation PR.

---

## 6. Cost limits (server-enforced)

Reuse existing credits holds/settlement (`packages/billing`). One credit ≈ one US cent of list AI usage after markup. Coordinator must reserve allowance **before** enqueue (already true for metered jobs).

| Plan id      | Display name | Monthly AI credits | Notes                                                              |
| ------------ | ------------ | ------------------ | ------------------------------------------------------------------ |
| `FREE`       | Individual   | 200                | + 2 free AI code reviews (skip credit hold); Market caps unchanged |
| `CREATOR`    | Pro          | 1_000              |                                                                    |
| `STUDIO`     | Pro Plus     | 3_000              | Scheduled Brain tasks called out in plan highlights                |
| `STUDIO_PRO` | Enterprise   | 8_000              |                                                                    |

**Holds (up-front estimates):** see `HOLD_CREDITS` — conversation 40, agent_run 60, plus assistant / review / fix holds. Measured cost settles after the job; remainder released.

**Unification rules:**

- Manual chat, scheduled Coordinator wakes, and opt-in review/fix **share** the studio credit pool (and demo AI job cap when demo overlay is on).
- Deterministic jobs (insights, anomalies, Guardian, update timing) cost **0** AI credits; they may only trigger Brain when material and budget remains (roadmap Director pattern).
- Exhausted budget: factual summary / empty investigation state; never silent model calls. Clear limit/reset in API errors.
- Roadmap freemium “~10 investigations/month” must **map onto** these plans/credits (or additive `PlanLimits`), not invent a parallel counter that bypasses holds.
- Staff / comp studios: existing exceptions only; still audit.

No client-only gate: HTTP, worker, and tools re-check entitlements.

---

## 7. Phased PR list

Docs-only and UI renames first; schema last. Each code PR: DESIGN.md, Brain/Coordinator/toolkits wording, six-question dashboard discipline, Playwright shots, Mika merges.

| Phase  | PR theme             | Scope                                                                                                                                                      | Gate                         |
| ------ | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| **P0** | This doc             | `docs/brain-unification-plan.md`                                                                                                                           | Review only                  |
| **P1** | Terminology UI       | Labels/nav/docs links: Agent → Brain; scheduled → Coordinator; toolkits copy. Redirects `/brain` ↔ `/ai`. No behavior change                               | Green CI + screenshots       |
| **P2** | Brain page shell     | Status (Active/Paused, last/next, monitors) + run history + chat + settings (answer modes, default game) composed on one page; Operations approvals linked | Green + e2e smoke            |
| **P3** | Assistant fold-in    | Experience/Studio assistant tasks → Brain starters + toolkits; keep `assistant.*` APIs behind flag or thin wrappers                                        | No removed Studio capability |
| **P4** | Coordinator triggers | Anomaly / release / audit upload → optional Brain investigation with budget; align with GameOps roadmap Director tick (no new queue transport)             | Quota + tenant tests         |
| **P5** | Meters & docs        | Display names, `/docs/agents` → Brain docs redirects, Learn catalog; optional meter alias                                                                  | Docs + billing display only  |
| **P6** | Deprecate (later)    | Remove dead `assistant.run` UI paths only after usage metrics; schema cleanup only with migration + dual-read plan                                         | Explicit approval            |

**Out of scope for early phases:** homepage hero rewrite; new Roblox scopes; Managed Agents; inventing benchmark/revenue numbers; merging without Mika.

**Coordination with Brain overview UX (SL-43):** that thread owns Overview bands, connect-card polish, answer styles. This plan does not open competing Overview PRs. Shared contract: Brain = one orchestrator + toolkits; Overview questions 1–3 stay on the game page; questions 4–6 deep-link into Brain / Coordinator status.

---

## 8. Non-goals

- Multiple concurrent “specialist agents” each with their own unconstrained chat.
- Cookie / `.ROBLOSECURITY` Roblox access.
- Automatic live-game writes without human approval.
- Fabricated demo metrics on authenticated Overview/Brain (mocks stay badged).
- Self-merge into `ops-combined`.

---

## 9. Open decisions (for Mika / Thierry)

1. Canonical path: `/brain` vs keep `/ai` forever with Brain labeling only.
2. Whether Operations remains a separate nav item or becomes Brain tabs (Coordinator / Approvals / History).
3. When to hard-deprecate `assistant.run` vs leave as internal toolkit implementation.
4. Exact mapping of roadmap “investigations/month” onto credit holds (Thierry + billing sign-off).
5. Any new homepage or pricing blurb mentioning Brain unification → Thierry copy sign-off before merge.
