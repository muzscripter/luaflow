# RobloxBench

First public benchmark of AI models on Roblox development tasks.

|         |                                                                |
| ------- | -------------------------------------------------------------- |
| Tasks   | `tasks/` (~30 seed items)                                      |
| Schema  | `schema/task.schema.json`, `schema/results.schema.json`        |
| Harness | `harness/` (Node 22+, no committed API keys)                   |
| Results | `results/leaderboard.json` (empty until a real run is written) |
| Method  | [METHODOLOGY.md](./METHODOLOGY.md)                             |
| Site    | `/research/robloxbench`                                        |

```bash
node harness/src/cli.mjs validate
node harness/src/cli.mjs run --provider mock --limit 5
node --test harness/src/*.test.mjs
```

Luau scripting / bug-fix tasks need the [`luau`](https://github.com/luau-lang/luau) or [`lune`](https://github.com/lune-org/lune) CLI on `PATH`. Without it those tasks are **skipped**, not failed.
