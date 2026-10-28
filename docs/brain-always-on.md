# H3 — Brain always-on (design proposal)

**Status:** proposal for Mika / Thierry. Not fully built in this PR. Existing scheduled agents + worker tick already cover a first slice.

## What exists today

| Piece                  | Behavior                                                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Schedules              | `HOURLY` / `DAILY` / `WEEKLY` on agents (`packages/agents` schedules)                                                                     |
| Worker tick            | `agents-tick` every **5 minutes** on the `system` queue (`apps/worker`)                                                                   |
| Run queue              | `agent.run` → `assistant` queue                                                                                                           |
| Caps (server-enforced) | Default **20** agents / org, **100** runs / day; `plan_limit_reached` skips further due starts                                            |
| UI                     | Agents and approvals → Scheduled (Active via next run / Paused); Overview **Monitoring** pills; Brain chat + run history under Operations |
| Plan marketing         | Pro Plus mentions “Scheduled agents”; no separate plan JSON field for schedule count yet                                                  |

Studio watcher template defaults to daily briefing-style reads. There is **no** product mode named “always-on” beyond picking `HOURLY`.

## Target UX (Brain always-on)

1. **One control per game (or studio):** Active / Paused, with **last run** and **next run**.
2. **Server-side only** — schedules and enforcement stay in worker + agents service (never client-only timers).
3. **Within plan / cost limits** — reuse `maxRunsPerDay` / agent caps; optionally add plan-tier schedule limits later.
4. **Surface** — status on game Overview Monitoring; run history and chat remain in **Brain** (`/ai`) and **Agents and approvals**.
5. **Terminology** — Brain (orchestrator + toolkits), Coordinator (update plans), watchers (scheduled continuous reads).

## Proposed build (follow-up if large)

1. Productize “Always on” as a first-class toggle that maps to `HOURLY` (or a quieter `DAILY` default) with clear cost copy.
2. Status strip: Active | Paused · last · next (already partially on Scheduled + Overview).
3. Wire plan entitlements for scheduled-run budgets when billing owns them.
4. Optional: digest into Brain conversation thread instead of only agent run list.

## Verified this PR

- Worker still registers `agents-tick` and calls `runDueSchedules`.
- Caps remain server-side; UI does not invent progress %.
- Overview Monitoring band labels scheduled / running / awaiting from real state.
