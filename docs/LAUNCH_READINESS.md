# Launch readiness

Where shipLua stands for a public beta, as of 27 October 2026. "Ready" means checked, not assumed.

## Ready

- Website, sign-up and email sign-in on `luaflow-web.onrender.com`. Roblox sign-in: the redirect to
  Roblox is verified; a full sign-in with a real account still needs one manual test.
- Guardian audits (Studio plugin, public script check). Place-file and Rojo-folder uploads were removed 2026-11-01.
- Tasks, releases, LiveOps events, AI agents with approvals, assistant conversations.
- MCP server (`/v1/mcp`) with token setup for Claude Code, Codex and Cursor; tokens revocable.
- Studio isolation in code and with database row-level security.
- Secret audit of the full git history: clean.
- CI: format, typecheck, lint, unit and integration tests, build, migration drift check, dependency
  audit and secret scanning, on `main` and on the deployed branch.
- Privacy policy and terms of service pages (plain-language drafts, not yet reviewed by a lawyer).

## Blockers for a public beta

| Blocker                                  | Owner            | Notes                                                                                 |
| ---------------------------------------- | ---------------- | ------------------------------------------------------------------------------------- |
| Own domain                               | Founder          | [DEPLOYMENT_SETUP.md](DEPLOYMENT_SETUP.md)                                            |
| Bot protection on sign-up and contact    | Code             | Turnstile, [CLOUDFLARE_SECURITY.md](CLOUDFLARE_SECURITY.md)                           |
| Hosted AI kill switch and spend alert    | Code and founder | Before inviting many testers                                                          |
| MCP setup on Windows                     | Code             | Setup snippets use bash `export`; add PowerShell versions and a clear disconnect flow |
| Backup restore tested once               | Founder          | Render dashboard                                                                      |
| Business email (`support@`, `security@`) | Founder          | Cloudflare Email Routing                                                              |

## Blockers for paid plans (later)

Business registration, Stripe in the business's name, credit ledger and Stripe test-mode billing
(subscriptions, trials, top-ups, refunds, webhooks), admin area, lawyer review of terms, refund
policy and billing terms pages, and a tested cancellation path. None of these are built yet.

## Monthly running cost today

About $27 per month on Render (three Starter services and a small Postgres; Redis on the free
tier), plus AI usage, which depends on how much testers use the assistant, reviews and agents.
