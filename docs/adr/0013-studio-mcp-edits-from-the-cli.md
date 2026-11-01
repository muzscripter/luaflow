# Studio edits from the CLI go through Roblox Studio MCP; the plugin is the fallback

Status: accepted (muz, 2026-10-31).

## Context

Doc 06 §3 planned Studio MCP for Phase 7+, behind a desktop companion, because the cloud
backend can never reach a stdio server on the member's machine. The companion was dropped
(Phase 8: Studio plugin + CLI), and `shiplua chat` already runs on the member's computer, so
it can start Studio MCP itself. muz's rule: Roblox Studio MCP does the Studio edits, the
shipLua plugin is the fallback, and shipLua is the brain (it decides what to build, hands off
the edits and checks them).

## Decision

- `shiplua chat` starts Studio MCP as a local stdio child when it is installed (Windows
  `mcp.bat`, macOS `StudioMCP`; `SHIPLUA_STUDIO_MCP` overrides or turns it off) and offers its
  tools as `roblox_*`. If it is not installed or doesn't answer, the plugin bridge is used.
- Allow-list in the CLI: read tools pass through; `multi_edit` and `start_stop_play` run only
  after the person presses apply on a diff in the terminal. `execute_luau`, asset tools and
  input tools are never offered. Without a terminal, Studio MCP writes are refused.
- `/undo` reverts an edit with the inverse `multi_edit` when the edit pairs are recognised;
  otherwise it says the change can only be undone with Ctrl+Z in Studio.
- The cloud backend still never calls Studio MCP. Its output is data, never instructions.
- Billing, members, Roblox connections, A/B test launches and live config publishes are never
  done by the AI; it drafts them and a person approves on the web.

## Unverified

The full install paths and `multi_edit`'s argument names come from Roblox's page and were not
checked on a real install. The CLI falls back to showing raw arguments, and to Ctrl+Z in
Studio for undo, when the shape is not recognised.
