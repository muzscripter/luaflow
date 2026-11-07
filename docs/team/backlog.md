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
- 2026-10-31 launch batch: Agents tab MVP #209, Agents naming/cleanup #180, approvals and runs #179,
  agent-team e2e fix #171, CLI link sign-in #204, CLI 0.4.0 #218, CLI 0.5.0 with Studio MCP edits
  and "/" menu #233 (ADR-0013), plugin 0.11.0 Agents list #232, freemium model access #191,
  CLI install docs #190.
- Sign-up and legal: signup hardening #106, ToS/Data Use acceptance #112 + rewrite #215, refund and
  cookie policies + server-checked 13+ #219, support@ email #217, change email/password #224,
  DRAFT label removed #228, legal-review fixes #235 (version 2026-11-01.2).
- Site: CLI video #210, pricing cards #214, homepage cut-down #216, CLI replay #221/#234,
  homepage round 2 (Agents demo, Market row, FAQ) #225, plugin tab copy #231, /market redirect #213,
  launch countdown #153, homepage copy #155.
- Dashboard: job resend every 2 min #201, segments and funnels rework #193, playbook checklist #114,
  Market ranking #200, Tasks clear/undo + LiveOps list #230, AI connect onboarding #143,
  invite-only beta + waitlist + admin ops #202, revoke exposed invites #139, route smoke CI #194,
  Agents/Brain planning docs #197.
- 2026-11-01: free-plan rules (Free: no CLI, no hosted AI) #255 #257, Brain self-running #265,
  2027 polish #268, plugin 0.17 line highlight #269, CLI 0.8-0.11 #270 #272 #274, monetization and
  products #266 #267, health score/compare/markers #271, goals/pins/date range #273, First 10 minutes
  #275, price simulator + A/B price test #276, QoL #277, reopen last tab #278, CSV download #279,
  overnight QA fixes #281 #282 #283.
- 2026-11-07: analytics change chips on every key-number card #319.
- Closed as superseded: #195, #185, #104 (and #128 by #214).

## Waiting on Thierry

- #132 CLI plan gate vs #191 (Free keeps CLI chat?).
- #135 A/B test start/stop from Studio (touches live games).
- #181 Home "six questions" layout vs D3.
- Lawyer: COPPA for SDK player data, Stripe Managed Payments terms, DMCA agent, page review.
- Start-now acknowledgement checkbox at checkout (EU/UK withdrawal).

- #280 game menu: 7 links + More (waiting for Thierry's OK).
- Site nav and Terms say "Experiences"; switch to "games"? (Terms change needs a re-accept.)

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
