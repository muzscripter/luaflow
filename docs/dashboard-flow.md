# Game Overview dashboard flow

Progressive disclosure on each experience’s Overview tab. shipLua branding only; real data or honest empties — never fake metrics.

## Flow (top → bottom)

1. **How it’s doing** — KPI row for the watched metrics (delta when compare is on; percentile bar only when benchmarks exist for that metric).
2. **What changed** — primary trend for the selected metric, with release markers when available.
3. **Focus** — Brain briefing from real command-center attention + insights (or empty: connect analytics / no briefing yet). One short headline, explanation, up to three actions.
4. **Monitoring** — scheduled / running / awaiting-approval from real `job_runs` and agent state. No simulated progress %.
5. **Side panels** — scheduled events, thumbnail experiments, revenue (actual vs estimated labeled).
6. **More (collapsed)** — recent releases, health summary, benchmarks — secondary detail behind progressive disclosure.

Connect wizard stays on Game home when analytics are not connected.

## Related surfaces

| Surface                       | Role                                                 |
| ----------------------------- | ---------------------------------------------------- |
| **Brain** (`/ai`)             | Orchestrator chat + Library; answer style per member |
| **Coordinator** (`…/updates`) | Next-update plan and ship timing for one game        |
| **Playbook** (`…/playbook`)   | Ideas that fit; setup (traits/checklist) secondary   |
| **Agents and approvals**      | Scheduled watchers, run history, proposal accept     |

## Clearest wins applied

- Shorter Monitoring empty copy; Focus band label (was “Why · focus”).
- Briefing card title shortened (section label already frames it).
- Releases / health / benchmarks folded under “More”.
- Playbook setup (About / Checklist / memory) folded under one expandable.
