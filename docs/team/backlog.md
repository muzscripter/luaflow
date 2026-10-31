# shipLua backlog

Kept by the shipLua Backlog agent. Carried over from Grok Bot on 2026-10-31.

## Decided by Thierry

- Plan model access (Agents tab and CLI): Free gets Haiku only; Creator gets Haiku + Sonnet;
  Studio and Pro get all models including Opus. Every plan pays in credits at current rates.
  Bring-your-own-key works on every plan. Beta testers and staff keep all models.
- Prices stay Free $0, Creator $15, Studio $39, Pro $99 unless Thierry changes them.
- The CLI agent loop runs on shipLua's servers; the CLI is a thin client.
- Naming: the product says "Agents"; "Brain" is only the coordinator's name inside the Agents tab.
- CLI agent (2026-10-31): Roblox's Studio MCP does the actual Studio work when available (list open
  Studios if possible, make the code changes); the shipLua plugin is the fallback. shipLua directs:
  what to build and how for this game (e.g. how daily rewards should fit its economy), then verifies.
- Antigravity is dropped ("just dont use it").
- Agents tab + Brain redesign build approved, on condition the PR review passes.

## Shipped

- Learn section (`/learn`, 8 lessons, (i) tips on chart captions), #187.
- White-on-white button fix #188, analytics arrows #186, CLI section on homepage #182.

## In progress (when Grok Bot stopped)

- Agents tab MVP (rev 7) + "Agents" naming everywhere (D7).
- Fixes for #191 (freemium credits / model access) and #190 (install + CLI docs).
- CLI P1: device login + first run.
- UX queue: T1-T5, tokens PR, D1-D6, D8 Billing nav move.

## Queued next

- Launch Prep page (only the playbook checklist exists).
- Peak CCU decline alert (decline alerts are partial).
- Game valuation (missing).
- Modules Library (missing).

## Later

- Learning Brain redesign (discuss with Thierry first).
- Brain card selection fix.
- Distributions renamed to "Player spread".
- Hugging Face models.
- Passkeys.
- End-to-end Roblox test.
- #128 pricing sign-off.
- #113 Brain always-on test (needs a manual test and an off switch first).
- Real inbox email: Zoho Mail free plan on shiplua.com (Brevo keeps sending app email).
- Stripe live mode (only Thierry can switch it; then wire checkout).
