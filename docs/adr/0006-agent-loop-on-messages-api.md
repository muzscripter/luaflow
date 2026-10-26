# ADR-0006: Server-side agent runs use a LuaFlow-owned step loop on the Messages API

Status: Accepted (2026-10-26)

## Options

1. Claude Agent SDK on the server. Batteries included, but its built-in file and shell tools run where the SDK runs, and permission decisions would sit inside SDK callbacks rather than a persisted state machine.
2. Managed Agents. Anthropic hosts the loop and sandbox; less control over step persistence and our policy engine.
3. Messages API (`@anthropic-ai/sdk`) with our own loop: one model call or one tool call per persisted step.

## Decision

Option 3 for server-side runs. The model proposes tool calls; LuaFlow persists each as a `tool_invocation`, evaluates it with the deterministic policy engine, and only then executes it. The Agent SDK is reserved for the desktop companion, operating on isolated working copies with its permission hook calling the backend policy engine. The API-side MCP connector is not used, because it would let the model reach tools without our policy check.

## Consequences

More code to own, but every step is inspectable, resumable, budgeted and approvable.
