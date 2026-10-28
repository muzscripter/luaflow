# H3 — Brain always-on

**Status:** first slice shipped (this PR). Complements Task G Brain rename ([#104](https://github.com/muzscripter/luaflow/pull/104)).

## Behaviour

| Control            | Behaviour                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------- |
| **Always on**      | Creates or enables a `STUDIO_WATCHER` on `HOURLY` schedule, named “Brain always-on”          |
| **Pause**          | Sets `enabled: false` (next run clears)                                                      |
| **Last / next**    | From agent `lastRun` and scheduled `nextRunAt`                                               |
| **Plan limit**     | `GET /agents` returns `usage.runsToday` / `usage.runsPerDay` (same cap `createRun` enforces) |
| **Run now**        | Manual kick via existing agent run endpoint                                                  |
| **Monitoring tab** | Always-on switch + recent `SCHEDULE` runs; chat history stays on **Chat**                    |

Server path unchanged: worker `agents-tick` (5 min) → `runDueSchedules` → `assistant` queue. Caps: default 20 agents / org, 100 runs / day (`plan_limit_reached`).

## UI

- Brain page (`/ai`): Chat (with Always-on strip when idle) · Monitoring · Library
- Overview Monitoring pills still reflect real scheduled / running / awaiting state

## Follow-ups

- Plan-tier schedule budgets in billing entitlements
- Optional digest into a Brain conversation thread
- Per-game always-on (today: whole-studio watcher; `projectId` already on create)
