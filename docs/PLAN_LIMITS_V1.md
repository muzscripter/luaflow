# shipLua plan limits v1

Pricing and billing copy in this change requires **Thierry's sign-off before merge**.
The defaults for the higher plans and branded model names are proposals for that review.

| Plan       | Monthly messages | Funnel groups/game | Experiments/game | Winner analysis |  History |
| ---------- | ---------------: | -----------------: | ---------------: | --------------- | -------: |
| Free       |               30 |                  1 |                1 | Pro upgrade     |  14 days |
| Pro        |            1,000 |                  5 |               20 | Included        |  90 days |
| Pro Plus   |            3,000 |                 20 |              100 | Included        | 180 days |
| Enterprise |            8,000 |                100 |              500 | Included        | 365 days |

Messages are an additional cap, not a promise that every message has the same cost.
Hosted AI still uses the existing token meter, credit reservations, settlement and
monthly spend caps. One credit can start a job; a zero balance pauses hosted AI
only. Private and shared saved funnel definitions both count; archived definitions
and experiments free a slot. Downgrades preserve existing data and definitions.
History limits apply to analytics queries and AI conversation access, without
deleting the underlying records. Analytics date queries allow the previous 14
completed UTC days plus the partial current day on Free; conversation access uses
a rolling 14-day window. Credit usage remains visible for the accounting
window regardless of the plan's analytics history allowance.

Backend operators can set `PLAN_POLICY_V1` to a JSON object keyed by the existing
stored ids `FREE`, `CREATOR`, `STUDIO`, `STUDIO_PRO`. Each entry may override
`name`, `model`, `modelName`, `messagesPerMonth`, `funnelGroupsPerGame`,
`experimentsPerGame`, `winnerAnalysis`, and `historyDays`. Caps are finite integers;
null and unknown fields are rejected. For example:

```json
{
  "FREE": {
    "name": "Free",
    "model": "claude-haiku-5-5",
    "modelName": "shipLua Quick",
    "messagesPerMonth": 30
  },
  "CREATOR": { "funnelGroupsPerGame": 5 }
}
```

Keep the Free model on the cheapest configured provider model. The default is
Haiku 5.5. Include plan model ids in the existing `ASSISTANT_MODELS` allowlist;
agent/CLI execution refuses an unavailable model rather than silently escalating
Free to an expensive one. Model ids stay real provider ids for billing; displayed
names come from backend configuration.

`AI_MODEL_RATES` can override provider rates by model id, with `input`, `output`,
and `cacheRead` in USD per million tokens. Unknown models retain conservative
fallback pricing, and the existing long-context Haiku rate and cache-write
surcharge still apply. `AI_CREDIT_MARKUP` and `AI_PLAN_TERMS` retain their existing
roles. Never put provider keys in either configuration object.

The dashboard header and connected plugin show the configured plan/model. Billing's
Credit usage tab includes balance, daily chart, breakdown, usage log and CSV.
`shiplua usage` reads the same studio data; `shiplua usage --csv` exports the log.
Existing usage responses bound recent event logs; CSV covers the displayed log.
Warnings appear at 80% and 100% of included credits, without stopping paid-for
remaining credits. Only AI spends credits.

Owners/admins can pause Brain scheduled agents and background monitoring in Billing.
These switches use studio-scoped feature-flag keys and are checked by shared workers;
manual tools, saved data and game event ingestion remain available.

Validation includes unit tests for configuration, count locking, plan resolution,
history boundaries, CSV injection protection and warnings, plus an API integration
tests for persistent automation controls, concurrent last-slot creation and
cross-tenant rejection. Desktop/mobile quota browser tests cover server counts,
locked cards and upgrade links. Billing and analytics database integration suites
have passed locally, along with all 217 API end-to-end tests. The 10 desktop/mobile
browser cases cover quota cards, usage warnings, chart/log visibility, configured
plan names and CSV downloads. CI remains required
before merge.

## Studio and game slots

`PLAN_LIMITS_OVERRIDE` configures `games` and `studios` per stored plan id.
Defaults come from the plan catalog; studio counts include owned workspaces only,
and game counts include non-deleted games across the owner's studios (archived
games still count, matching enforcement). The Studios and Games pages display
server counts such as “2 of 3 studios” and show a locked next card at the cap.
Add buttons, quota errors, plugin setup and CLI errors link to `/pricing`.
Creation rechecks the limit under an owner-row transaction lock so concurrent
requests cannot both take the last slot.
