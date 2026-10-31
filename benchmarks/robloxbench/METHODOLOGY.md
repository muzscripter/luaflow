# RobloxBench methodology

RobloxBench is a lean, public evaluation suite for AI models on **Roblox development** tasks: Luau scripting, Open Cloud / API knowledge, bug fixing, DataStore and remote security, and analytics reasoning over sample metrics.

Suite version: **0.1.0** (seed set).

## Why this exists

General code benchmarks (HumanEval, LiveCodeBench) and software-engineering benchmarks (SWE-bench) measure important skills, but they under-represent Roblox-specific work: Luau idioms, replication trust boundaries, DataStores, remotes, and Roblox analytics semantics. RobloxBench is a first public slice of that domain — intentionally small, executable, and honest about empty leaderboards.

## Related benchmarks (design debt we borrow)

| Benchmark         | What we reuse                                                                                                    | What we do not copy blindly                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **HumanEval**     | Function synthesis + hidden unit tests; pass/fail on execution; short prompts                                    | Python-only puzzles; saturated items; no Roblox APIs                     |
| **SWE-bench**     | Fail-to-pass framing for bugfix; grade only when tests go red→green without inventing narrative scores           | Full Docker repo harness; multi-file agent loops (out of scope for v0.1) |
| **LiveCodeBench** | Scenario diversity beyond codegen; contamination awareness; skip/filter when an environment piece is unavailable | Contest scrapers and continuous monthly refresh (planned later)          |

Scoring vocabulary:

- **passed** — grader accepts the completion
- **failed** — grader rejects the completion
- **skipped** — cannot grade (e.g. `luau` / `lune` CLI missing). Skips are **excluded from the score denominator**, similar to LiveCodeBench’s practice of reporting over the evaluable slice rather than inventing zeros for missing tooling

Primary public metric: **pass rate** = `passed / (passed + failed)` on the seed suite (or a declared subset). Category breakdowns use the same rule.

## Task categories

1. **luau_scripting** — write a Luau module; grade with the Luau CLI (or Lune) against unit tests (HumanEval-style).
2. **api_qa** — short factual answers about Roblox Open Cloud, OAuth, analytics, webhooks (exact / normalized match).
3. **bug_fix** — repair a buggy module so tests pass (SWE-bench-lite / fail-to-pass).
4. **security** — remotes, DataStores, secrets replication; exact, JSON checklist, or keyword rubric.
5. **analytics** — reason over **synthetic** sample metrics shaped like Analytics Query API fields (`ClientCrashRate15m`, memory buckets, OOM exits, peak CCU). Samples are labeled synthetic; they are not live studio data.

## Harness

Location: `benchmarks/robloxbench/harness`.

```bash
cd benchmarks/robloxbench
node harness/src/cli.mjs validate
node harness/src/cli.mjs run --provider mock
# Real models (keys from env only — never commit):
ANTHROPIC_API_KEY=… node harness/src/cli.mjs run --provider anthropic --model claude-opus-4-5
OPENAI_API_KEY=… node harness/src/cli.mjs run --provider openai --model gpt-4.1
```

Providers: `mock` (default), `anthropic`, `openai`, `openai-compatible` (`OPENAI_BASE_URL` / `ROBLOXBENCH_BASE_URL`).

Artifacts:

- per-run `summary.json` + `details.json` under `results/runs/<runId>/`
- optional `--write-leaderboard` appends to `results/leaderboard.json`

The public site reads `results/leaderboard.json`. An empty `runs` array means **no results yet** — the UI must not invent numbers.

## Contamination and honesty

- Seed tasks are original to shipLua / RobloxBench; still treat future model training as a contamination risk.
- Do not paste private game source or production secrets into tasks.
- Prefer dated suite versions; when tasks change materially, bump `suiteVersion` and keep old run rows labeled.
- Mock provider results are for harness smoke tests only and should not be published as a model ranking.

## Non-goals (v0.1)

- Multi-turn agents with Studio MCP / place mutation
- Downloading real places (no public place-file API; see product integration limits)
- Claiming correlation with commercial studio outcomes
- Filling the leaderboard with estimated or placeholder model scores

## Extending the suite

1. Add `tasks/rb-….json` conforming to `schema/task.schema.json`
2. Update `tasks/manifest.json` (`node` generator or hand edit)
3. `node harness/src/cli.mjs validate`
4. Prefer executable graders (`luau_tests`, `exact_answer`, `json_match`) over open rubrics
