# AI cost and speed

What ShipLua does to keep AI cheap and fast, which Claude API features we use, which we skip, and
why. Checked against the Claude docs on 2026-10-27.

## What ShipLua's AI does, in plain words

- **Ask it about your game.** "Why did players drop on Saturday?" It reads your stored Roblox
  numbers, releases, tasks and player feedback, answers in a few lines, and links what it read.
- **It plans, a person decides.** It can draft tasks, release plans, LiveOps events and A/B tests.
  Nothing changes until someone on the team accepts it.
- **A/B tests from ideas that fit your game.** It turns playbook ideas into test outlines (for
  example two progression speeds for two groups of players), sizes how long the test must run,
  and reads the result honestly: no "winner" the numbers don't support.
- **Agents that run on their own.** A studio watcher or release guard can run on a schedule and
  tell you what needs a person today.
- **Code review and fix suggestions** for scripts you upload or check from the Studio plugin.

## What we changed in this pass

### Prompt caching (on everywhere)

Every AI call used to send the full rules (about 2 thousand tokens, mostly the Roblox playbook,
plus about 40 tool definitions) at full price, and every step of an agent run re-sent the whole conversation so far.
Now:

- The rules that are the same for every studio are sent first as one block marked for caching.
  Anything about your studio, your role, the game in context or the tool list comes after it.
  After the first call, those rules cost 10% of the normal input price on Haiku 5.5 (5% on
  Opus 5.5 and Sonnet 5.5).
- Agent runs and assistant replies also cache the conversation as it grows, so step 2 of a run
  re-reads step 1 from cache instead of paying for it again. A typical 4-step answer re-reads
  most of its prompt from cache on steps 2 to 4.
- Experience assistant, AI code review and fix suggestions cache their fixed system prompt.
- Billing prices cache writes (1.25x input) and cache reads at the documented rates. Haiku 5.5
  cache reads were priced at the full input rate before; they are now $0.01 per million tokens.
  Agent runs and assistant replies pass the savings on. The experience assistant, code review and
  fix suggestions are still metered as if uncached (a follow-up can pass the cached counts
  through those services).
- Caching also makes replies start sooner, since cached tokens skip most of the prompt work.

### Shorter answers ("caveman" mode, the sensible version)

Output tokens cost 5x input. Both prompts now say: lead with the answer, then only what supports
it, no preamble and no closing offers. We did not make the AI talk like a caveman; studio owners
and their teams still need full sentences.

## Features we looked at

| Feature        | Fits ShipLua?              | Why                                                                                                                                                                                                                                                                                                                                                         |
| -------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prompt caching | **Yes, done**              | Biggest free win. Same answers, much cheaper input.                                                                                                                                                                                                                                                                                                         |
| Tool search    | **Not yet**                | The assistant offers about 40 tools. With caching, their definitions are already billed at 10%. Tool search adds a search step to most answers, which costs a turn and makes replies slower. Worth it past roughly 80 to 100 tools, or once third-party MCP tools get plugged in.                                                                           |
| Memory tool    | **No**                     | It lets the model write its own memory files. ShipLua's game memory (PR #31) is better for us: the AI only suggests a line and a team member keeps or removes it, it is stored per studio in our database with tenant checks, and it shows on the game page. We keep that.                                                                                  |
| Managed Agents | **Not for the core agent** | It runs the agent loop on Anthropic's servers. ShipLua's loop checks every tool call against the member's permissions (ADR-0006) and keeps all studio data in our database; Managed Agents stores session history on Anthropic's side and is not ZDR-eligible. Could fit later for a separate, sandboxed job (for example running a script in a container). |
| Advisor tool   | **Next step**              | Lets the cheap default model (Haiku 5.5) ask Opus 5.5 for a short plan on hard questions, inside one request. Good fit for "plan my next update" style questions. Needs billing to price the advisor's tokens at Opus rates first, so it is not switched on in this pass.                                                                                   |
| Batch API      | **Not yet**                | 50% off, but results can take up to 24 hours and each request is one model turn. Our scheduled agents take several tool-calling turns, so a batched run could take hours. Fits a future single-turn job, such as a weekly written summary per game or re-scoring all feedback themes overnight.                                                             |
| Fast mode      | **No**                     | Only on Opus models, and it costs 2x. ShipLua defaults to Haiku 5.5, which is already fast and cheap. It could be an opt-in for Opus users who want speed.                                                                                                                                                                                                  |

## Open-source analytics tools and MCP servers we could reuse

Licences are from memory as of late 2026; read the LICENSE file before copying any code.
MIT, Apache-2.0 and BSD can be reused in a closed commercial product with attribution. AGPL and
GPL code cannot be mixed into ShipLua's closed code; run it as a separate service or only take
ideas.

| Project                  | What it is                                        | Licence                                   | How we could use it                                                                        |
| ------------------------ | ------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| GrowthBook               | A/B testing and feature flags with a stats engine | MIT (core; enterprise folder is separate) | Reference for experiment stats (CUPED, sequential testing)                                 |
| Unleash                  | Feature flags                                     | Apache-2.0                                | Ideas for gradual rollouts of remote configs                                               |
| Flagsmith                | Feature flags and remote config                   | BSD-3-Clause                              | Same as above                                                                              |
| PostHog                  | Product analytics, funnels, experiments           | MIT outside its `ee` folder               | Funnel and retention query patterns; its MCP server shows how to expose analytics to an AI |
| Umami                    | Simple web analytics                              | MIT                                       | Lightweight event ingest ideas                                                             |
| Cube                     | Semantic layer over SQL                           | Apache-2.0                                | A metrics layer the AI can query safely                                                    |
| ClickHouse               | Fast column database for events                   | Apache-2.0                                | If SDK events outgrow Postgres                                                             |
| ClickHouse MCP server    | MCP server for ClickHouse queries                 | Apache-2.0                                | Pattern for read-only analytics tools                                                      |
| DuckDB                   | In-process analytics database                     | MIT                                       | Fast offline reports and exports                                                           |
| Apache Superset          | BI dashboards                                     | Apache-2.0                                | Dashboard ideas; could run alongside                                                       |
| Evidence                 | Reports as code                                   | MIT                                       | Weekly report layout ideas                                                                 |
| GameAnalytics Roblox SDK | Roblox analytics SDK                              | MIT                                       | Event naming and session handling ideas for our Roblox SDK                                 |
| Roblox Studio MCP server | Roblox's own Studio MCP                           | MIT                                       | Already the route for agents to read the open place                                        |
| MCP reference servers    | Official example MCP servers                      | MIT                                       | Server patterns for ShipLua MCP                                                            |
| Plausible                | Web analytics                                     | AGPL-3.0                                  | Ideas only, or run as a separate service                                                   |
| Matomo                   | Web analytics                                     | GPL-3.0                                   | Ideas only                                                                                 |
| Metabase                 | BI dashboards                                     | AGPL-3.0                                  | Ideas only, or run as a separate service                                                   |
