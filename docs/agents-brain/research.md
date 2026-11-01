# Agents + Brain: research on multi-agent work and approvals

Status: research only, no feature code. Spec: luaflow#156 comments 6513106023, 6513299038, 6513305522. Terms match `design/SPEC.md`: **Agent**, **Brain** (the coordinator, listed as an Agent), **Approvals** (inbox #179), **Approve / Approve always / Deny**, credits (not dollars) in the UI.

## How this was checked

- Every link below was loaded with a fetch on 2026-10-30 (one was reached through a redirect, noted). A claim is taken from the page that was loaded; where the fetch returned only a summary, it is marked.
- The session could only reach `github.com` and `code.claude.com`. These hosts did not resolve and were **not** read, so their links are left out: `docs.langchain.com`, `openai.github.io`, `docs.crewai.com`, `developers.openai.com`, `cursor.com` / `docs.cursor.com`, `docs.devin.ai`, `create.roblox.com`, `blog.langchain.com`. Anything that would have needed them is marked **unverified**.
- Licenses are what the repo page or the doc page stated. Docs sites without a stated license are marked "not stated".

## Contents

1. LangGraph
2. OpenAI Agents SDK
3. Claude Agent SDK (and Claude Code subagents)
4. CrewAI
5. Approval UX: Codex, Claude Code, Cursor, Devin
6. Roblox Studio MCP
7. What we take (summary table)
8. Gaps to close before building

---

## 1. LangGraph

Links (loaded):

- Repo: <https://github.com/langchain-ai/langgraph> (MIT)
- Supervisor library: <https://github.com/langchain-ai/langgraph-supervisor-py> (MIT, repo archived; its README recommends the tool-based supervisor pattern for new work)

What the repo README says: LangGraph is "a low-level orchestration framework for building stateful agents", with durable execution (agents resume after failures), human-in-the-loop (inspect and change an agent's state mid-run) and memory (short-term and across sessions). Those are the project's own claims.

Relevant to shipLua:

- **Brain as supervisor.** A central supervisor decides which worker handles a task and gets one handoff tool per worker (`create_handoff_tool`). Handoff tools can carry extra arguments such as a task description. This is the shape of Brain handing a brief to an Agent. Maps to our `Thread.task`.
- **Hierarchy by nesting.** A compiled supervisor can be a worker of another supervisor. This is the idea behind our depth cap (`maxDepth`).
- **Control what flows back.** `output_mode` is `full_history` or `last_message`. Our default should be last message only plus a done summary (matches the SPEC "done summary with spend"), so the Brain's context stays small.
- **Pause and resume for approval.** The README links an `interrupts` page for human-in-the-loop. A web search result (not fetched, **unverified**) describes `interrupt()` plus resuming with `Command(resume=...)`, with approve, edit and reject patterns, and says interrupts need a checkpointer so a paused graph can wait indefinitely. We already keep job state in Postgres (`job_runs`, ADR-0004), so a pending Approval is a durable row, not process memory.
- **Not adopted as a dependency.** CLAUDE.md says server agent runs use a LuaFlow-owned step loop with policy checks per tool call (ADR-0006). LangGraph is a design reference only.

## 2. OpenAI Agents SDK

Links (loaded via GitHub, since `openai.github.io` did not resolve):

- Repo: <https://github.com/openai/openai-agents-python> (MIT)
- Handoffs: <https://github.com/openai/openai-agents-python/blob/main/docs/handoffs.md>
- Guardrails: <https://github.com/openai/openai-agents-python/blob/main/docs/guardrails.md>
- Human in the loop: <https://github.com/openai/openai-agents-python/blob/main/docs/human_in_the_loop.md>

Relevant to shipLua:

- **Handoffs are tools.** The model sees each handoff as a tool such as `transfer_to_refund_agent`. By default the receiver sees the whole history; an `input_filter` trims it. Filters do not redact tool arguments already copied into messages. Take: hand-offs carry a brief, not history, and we redact in our own code.
- **`on_handoff` cannot veto.** It runs a callback and does not change the destination; to block a transfer you raise at the start. Take: put the "may this Agent spawn or message that Agent" check in policy, not in the callback.
- **Guardrails have three places.** Input (first agent only), output (last agent only) and tool guardrails (every function-tool call, including local MCP tools; not handoffs or hosted tools). A tripwire halts the run with an exception. Take: our per-tool-call policy check is the equivalent of a tool guardrail, and it must run on every call, not only the first or last Agent.
- **Parallel vs blocking guardrails.** In parallel mode the agent may already have spent tokens or run tools before a tripwire cancels it; `run_in_parallel=False` avoids that. Take: for risky tiers use the blocking form (check first, then run).
- **Approvals pause the run.** `needs_approval` is `True` or a per-call function. If the SDK cannot safely inspect arguments it requires manual approval (fail closed). A paused run lists `interruptions` (agent name, tool name, arguments); you call `approve` or `reject`, with `always_approve` / `always_reject` to persist a decision, and a custom rejection message. Resume with the saved state. This is the closest published match to our Approve / Approve always / Deny.
- **Warnings worth copying.** A serialized run state holds pending tool calls and arguments, so keep it server-side and authenticate reviewers. Approval does not guarantee exactly-once execution; use idempotency keys for consequential tools. Both belong in the plan: Action rows need an idempotency key.

## 3. Claude Agent SDK and Claude Code subagents

Links (loaded; `platform.claude.com/docs/en/agent-sdk/overview` redirects to the `code.claude.com` URL):

- SDK overview: <https://code.claude.com/docs/en/agent-sdk/overview>
- SDK subagents: <https://code.claude.com/docs/en/agent-sdk/subagents>
- SDK permissions: <https://code.claude.com/docs/en/agent-sdk/permissions>
- Subagent files: <https://code.claude.com/docs/en/sub-agents>
- Hooks: <https://code.claude.com/docs/en/hooks>
- Python SDK repo: <https://github.com/anthropics/claude-agent-sdk-python>

License: the Python repo has an MIT `LICENSE` file; its README says use of the SDK is governed by Anthropic's Commercial Terms of Service except for components with their own license. The docs overview says the same about the Commercial Terms. Docs license text: not stated.

Relevant to shipLua:

- **Subagent = definition + fresh context.** An agent definition has a `description` (when to delegate), a `prompt`, optional `tools`, `disallowedTools`, `model`, `maxTurns` and `permissionMode`. A subagent starts with a fresh context; the only thing passed in is the delegation prompt, and only its final message returns. Maps to our Agent fields (role, instructions, tools, model) and to a Thread with a task brief and a done summary.
- **Tool restriction by omission.** A tool left out of `tools` is not in the subagent's session at all (no prompt, no error). Take: an Agent without the LiveOps tool should not see it, rather than see it and get denied.
- **Documented caps on a tree of agents.** Because a subagent can spawn subagents, the docs list three limits: depth (default 3 layers, env `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`; at the limit the spawn tool is withheld), concurrency (default 20; a refused spawn returns "Concurrent subagent limit reached") and spend (`maxBudgetUsd` / `max_budget_usd`; refuses new subagents, stops background ones, ends the run with `error_max_budget_usd`). These are the same three caps as our `maxAgents`, `maxDepth` and run budget, and a good model for the refusal text the Brain sees.
- **Permission evaluation order (SDK).** Hooks, then deny rules, then ask rules, then permission mode, then allow rules, then a `canUseTool` callback. Deny rules apply even in `bypassPermissions`; a hook "allow" does not skip deny or ask rules. Take the same order for shipLua: hard rules first, then Agent grants, then the tier.
- **Start strict, loosen later.** The permissions page says the mode can change mid-session: "start restrictive and loosen permissions as trust builds". Matches the owner's "start strict" line.
- **Mode precedence for subagents.** A subagent inherits `plan`, `acceptEdits`, `auto` or `bypassPermissions` from the main session, and a `bypassPermissions` value set on a subagent is never applied. Take: a spawned Agent can never have more rights than its spawner.
- **Hooks as the enforcement point.** `PreToolUse` returns `allow`, `deny`, `ask` or `defer`; exit code 2 blocks; a hook that fails or times out does not block unless `onFailure` is `block`. Take: our policy check must fail closed.
- **Unverified for us:** whether the SDK may be used inside a multi-tenant hosted product with our billing. The terms point at the Commercial Terms; the overview also says third parties may not offer claude.ai login. We use our own step loop (ADR-0006), so this is background only.

## 4. CrewAI

Links (loaded):

- Repo: <https://github.com/crewAIInc/crewAI> (README: "CrewAI is released under the MIT License")

Relevant to shipLua (README level only; `docs.crewai.com` and the docs files in the repo did not load, so detail is **unverified**):

- **Crews and Flows.** A crew is a group of agents with roles, goals and expertise working on multi-step tasks. Flows are event-driven, keep state between steps and allow branching. Take: our Team (roles) plus a Run (Brain loop with state) fit the same split.
- **Hierarchical process.** The page summary said a manager is assigned to a crew and delegates tasks and validates results, as an alternative to the sequential process. The wording of that summary was unclear and the docs page could not be loaded, so treat the exact options (manager agent vs manager model) as **unverified**.
- Take: role plus goal as the one-line description in the Team list; a manager that validates results is the Brain's Review step.

## 5. Approval UX

Only what loaded pages state. For three of the four products the official docs could not be loaded.

### Claude Code (loaded)

Links:

- Permissions: <https://code.claude.com/docs/en/permissions>
- Permission modes: <https://code.claude.com/docs/en/permission-modes>

- **Modes:** `default` (shown as Manual: prompts on first use of each tool), `acceptEdits`, `plan` (propose a plan; edits blocked until approved), `auto` (a separate classifier reviews actions instead of the person), `dontAsk` (anything that would prompt is denied), `bypassPermissions` (only for isolated containers or VMs).
- **Rules:** allow, ask and deny lists; deny rules block in every mode, including `bypassPermissions`. Broad allow rules such as `Bash(*)` are dropped on entry in auto mode; narrow ones stay.
- **"Don't ask again" has a scope.** The permissions page lists it per tool type: bash commands permanently per repository and command, file edits until session end, web fetch per repository and domain. Take: our Approve always is scoped (Agent + action type + game, 30 days) and should be shown with its scope before the click.
- **Protected paths and never-auto actions.** Some writes are never auto-approved (for example `.git`, `.claude`) and some actions prompt even in the most open mode (explicit ask rules, recognized critical deletes). Take: a short list of actions that no grant can ever cover (live game, money), as in the SPEC.
- **Auto mode fallback.** After 3 blocks in a row or 20 total, auto mode pauses and prompting resumes. Take: if an Agent is denied repeatedly, stop it and ask the owner, instead of letting it retry.
- **Classifier blocked-by-default list** includes production deploys and migrations, force pushes, and sending sensitive data out. Take: it is a model, not a guarantee; the page itself says auto mode "doesn't guarantee safety".

### OpenAI Codex (mostly unverified)

- Loaded: the repo <https://github.com/openai/codex> is Apache-2.0. Its README and `docs/sandbox.md` do not name approval modes; `docs/sandbox.md` only points to `developers.openai.com/codex/security`, which did not resolve.
- **Approval mode names, sandbox names and defaults: unverified.** Do not quote them. Re-check once that host is reachable.

### Cursor (unverified)

- `cursor.com` and `docs.cursor.com` did not resolve. Nothing about its agent or auto-run settings was read. **Unverified**; no claims made.

### Devin (unverified)

- `docs.devin.ai` did not resolve. Nothing about Devin sessions or approvals was read. **Unverified**; no claims made.

## 6. Roblox Studio MCP

Links (loaded):

- Official docs source, "Studio built-in MCP server": <https://github.com/Roblox/creator-docs/blob/main/content/en-us/studio/mcp.md> (repo licenses: prose CC-BY-4.0, code samples MIT). The rendered page on `create.roblox.com` did not resolve.
- Earlier standalone server: <https://github.com/Roblox/studio-rust-mcp-server> (MIT; the repo page says archived and read-only as of 2026-04-03, "no longer being actively developed", and recommends the built-in server).

What the docs page states:

- **Built into Studio**, speaks MCP over **stdio** (a local process). Needs the latest Studio and an MCP client on the same computer.
- **Setup:** in Studio, Assistant, Manage MCP Servers, turn on "Enable Studio as MCP server", then connect a client (quick connect for several clients, JSON config with a `Roblox_Studio` entry, or a CLI command). Launch commands are `%LOCALAPPDATA%\Roblox\mcp.bat` on Windows and `.../RobloxStudio.app/Contents/MacOS/StudioMCP` on macOS.
- **Tools (as listed):** `script_read`, `multi_edit`, `script_search`, `script_grep`; `generate_mesh`, `generate_material`, `generate_procedural_model`, `wait_job_finished`, `search_asset`, `insert_asset`, `upload_image`, `store_image`; `subagent`, `search_game_tree`, `inspect_instance`; `execute_luau` (Edit, Client or Server data model); `get_studio_state`, `start_stop_play`, `get_console_output`, `screen_capture`; `character_navigation`, `user_keyboard_input`, `user_mouse_input`; `http_get`, `skill`; `list_roblox_studios`. Every call takes a `studio_id` to pick a Studio instance.
- **Warning on the page:** clients can read and modify open places, so connect only trusted clients.
- **Must Studio be open?** The page does not say it in so many words. It is a Studio feature enabled in Studio and calls target a running Studio by `studio_id`, so Studio running is implied. Treat as **unverified** until tested.
- **Older server (archived repo):** tools `run_code`, `insert_model`, `get_console_output`, `start_stop_play`, `run_script_in_play_mode`, `get_studio_mode`; a Studio plugin long-polls a local server, so Studio must be open with a place loaded.

Relevant to shipLua:

- Our plugin is built on HttpService to the API with an `lfs_` token and a CLI bridge (CLAUDE.md). The built-in MCP is stdio only and local, so the hosted Brain cannot call it directly. The path stays: hosted Agent proposes, the plugin or the CLI bridge on the person's machine runs Studio-side steps.
- `execute_luau` can change the open place. That is a write-class tool: it maps to "Apply" in the sandbox (Studio place only, one-step Undo) and never to the live game. Anything that publishes stays in Approvals.
- The `subagent` tool is listed but not described on the page. What it does is **unverified**.
- Tool output (console, screenshots, instance data) is data, not instructions (CLAUDE.md rule 8).

---

## 7. What we take

| Source                                           | What we take                                                                                       | Maps to shipLua                                                 |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| LangGraph supervisor                             | Coordinator with one handoff per worker; handoff carries a task; return last message only          | Brain hands off a task brief; Thread shows brief + done summary |
| LangGraph interrupts (README; detail unverified) | Pause for a person, durable until resumed                                                          | A pending Approval is a Postgres row; runs survive restarts     |
| OpenAI handoffs                                  | Handoff as a tool; filter what the next Agent sees                                                 | Hand-off passes a brief, not history; redact in our code        |
| OpenAI tool guardrails                           | Check on every tool call; blocking mode for risky ones                                             | Policy check per call, before the call runs                     |
| OpenAI `needs_approval` + interruptions          | Per-call approval, fail closed, approve/reject, always variants, idempotency, server-side state    | Approve / Approve always / Deny; Action idempotency key         |
| Claude Agent SDK subagents                       | Definition = description, prompt, tools, model, max turns; fresh context; tools omitted not denied | Agent fields; Agent without LiveOps never sees the tool         |
| Claude Agent SDK caps                            | Depth, concurrency and spend caps with clear refusal text                                          | `maxAgents`, `maxDepth`, run budget in credits                  |
| Claude Agent SDK permission order                | Hooks, deny, ask, mode, allow, callback; deny wins everywhere; spawned never exceeds spawner       | Hard rules first, then grants, then tier                        |
| Claude Code modes and rules                      | Plan-first, ask/deny lists, scoped "don't ask again", never-auto list, stop after repeated denials | Strict by default; scoped Approve always; pause after repeats   |
| CrewAI (README only)                             | Role + goal per agent; manager validates results                                                   | One-line role in Team; Brain Review step                        |
| Roblox Studio MCP                                | Local, stdio, can modify the open place; tools like `execute_luau`                                 | Studio steps go through plugin/CLI bridge; Apply = sandbox      |
| Codex, Cursor, Devin                             | Nothing verified                                                                                   | Re-research when their docs can be reached                      |

Risk tiers from the spec, with the evidence behind each:

| Tier                              | Examples (spec)                                              | Evidence                                                                                                           |
| --------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Auto                              | Read game/analytics/docs, draft code, sandbox tests          | Claude Code lets reads run without a prompt; plan mode for drafting                                                |
| Reviewer Agent                    | Code diffs, funnels, A/B setup                               | Manager-validates pattern (CrewAI README, LangGraph supervisor); no source covers a reviewer-as-approver in detail |
| Owner via Approvals               | Publish, prices/Robux, player messages, deletes, over budget | OpenAI `needs_approval`; Claude Code rules that no mode overrides                                                  |
| Never grantable by Approve always | Live game, money                                             | Claude Code "actions no mode auto-approves"; matches SPEC (06, 09)                                                 |

## 8. Gaps to close before building

- Re-check Codex, Cursor and Devin approval UX once their docs hosts are reachable; this file makes no claim about them.
- Re-check LangGraph interrupts and CrewAI hierarchical process on their own docs pages (not loaded).
- Test whether the built-in Studio MCP needs Studio open and what its `subagent` tool does.
- Confirm exact tool names with Roblox before showing tool lists in the UI; the list above is from a docs source file and may change.
- None of the numbers here are shipLua decisions. The 3-layer and 20-agent figures are Claude Agent SDK defaults; the 30 days and the plan caps are the SPEC's.
