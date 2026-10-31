# Handoff from Grok Bot (2026-10-31)

Where the Grok Bot team stopped, so Mika and the Claude agents can pick it up. Check each item's
current state on GitHub before acting; this is a snapshot.

## Coding work that was running in Cursor cloud agents

Grok Bot ran these as Cursor cloud agents. Several had already failed once on Cursor usage
limits. Treat them as not finished unless the PR shows the work.

1. **UX queue** (one small PR each into ops-combined, in order): T1-T5 from the UX Lead's
   spec-01 + rev1; tokens PR (warn colours coral `#eb9f86` dark, light `#a8503a` instead of
   `#9a5806`, no amber/yellow, grain and waves removed inside the app only and kept subtle on the
   homepage, DESIGN.md synced); D1-D6 from dash-proposal-02; D8 Billing nav move ("Plan and
   billing" under Settings next to Permissions, one Billing entry, `/billing` keeps working, no
   billing logic or copy changes). Screenshots at 390 and 1440 in dark and Classic.
   Related open PRs: #198, #199, #175, #192, #196.
2. **Agents tab MVP (rev 7) + D7 naming.** Spec: `docs/agents-brain/design/` and #156 comments
   6516224884, 6516196856, 6516677684, 6516559227. Sidebar like Grok Bot's (search and + at the
   top, pinned coordinators with Brain marked as primary, Agents list with avatar, name and
   preview), create named agents, chat with real tools, agent-to-agent messages labelled
   "Message sent from <Agent>", split view up to 4 chats, stop all ("Stopped by you"). D7:
   "Agents" naming everywhere, `/brain` → `/app` and `/app/:org/brain` → `/app/:org/ai`
   redirects. Don't touch billing or the homepage. Related: #197, #185, #180.
3. **Fixes on #191 (freemium) and #190 (install + CLI docs)**, pushed to the existing branches.
   #191 comments 6516572918, 6516581443, 6516587095; #190 comment 6516574123. Key points: add
   `docs/agents-brain/design/` to `.prettierignore`; make verify and verify-full pass; never fall
   back silently to FREE; allow-list models by roster id; refresh the credit meter every 60 s or
   after each run; tell users before switching a saved model or scheduled run; beta testers and
   staff keep all models; pricing page gets a hosted-models row and "CLI chat on every plan";
   #190 links `/download` and has no hard-coded shiplua.com URLs.
4. **CLI P1: device login + first run.** Plan: the CLI agent plan on #156 (the 243-line file was
   on Grok Bot's computer; the posted version is
   https://github.com/muzscripter/luaflow/issues/156#issuecomment-6516910442, updated so the loop
   runs on the server).

## Review fixes not yet restarted

- #153: player counts overlap at 390 px.
- #180: rebase; Terms and Security cover all AI agents; two grammar fixes.
- #181: unknown player counts must not count as zero; no "no reviews yet" while loading.
- #179: inbox focus handling must also exclude `[role=alertdialog]`; test that scheduled jobs
  like `audit.ai_review` don't get `actor_not_human`.
- #171: rebase; check whether the CLI, Studio plugin and MCP need to handle `mfa_required` 403.
- #135 (Studio plugin A/B tests): rebase after #180, keep plugin version 0.8.6.
- Merge order the Overseer set: #153 → #180 → #181 → #179.

## Held for Thierry or the Overseer

- #128 pricing (merge after #122), #113 Brain always-on (needs manual test + off switch),
  #112 ToS acceptance (blocks every user until accepted; hold unless text is final),
  #106 signup hardening, #147 homepage, #155 marketing copy.

## Design work Thierry asked for

- Mockups of the full interactive CLI terminal and a short animation of it, plus an overview of
  how the Studio plugin, terminal and dashboard connect (see the Designer agent).

## Not carried over

- Grok Bot's scheduled checks (Mika checked PRs every 30 min). Set them up again as Claude Code
  routines if Thierry wants them running without a session open.
- Files on Grok Bot's cloud computer (`/workspace/shiplua-*`), which can't be reached from here.
