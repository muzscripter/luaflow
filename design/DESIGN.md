# LuaFlow marketing site: design direction

Scope: the public website (`apps/web/app/(site)`, `apps/web/components/site`). The signed-in app and the
shared UI primitives follow the same tokens but are owned separately.

## Positioning

LuaFlow is the Roblox studio operations platform: projects, releases, LiveOps, analytics, AI operations
and Guardian audits in one workspace. Guardian is one module, not the product.

Headline: **Your entire Roblox studio. One workspace.**

## Three directions considered

|               | A. Workspace-first                                                                             | B. Morning briefing                                                                                  | C. Publisher portfolio                                                          |
| ------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Idea          | The hero is the product: a full operations workspace at real size, headline set tight above it | The hero is a typeset daily briefing ("3 things need you today") that unfolds into the product below | Game artwork leads; the operations panel sits over a large experience thumbnail |
| Hero          | Left-aligned headline, product panel full container width                                      | Editorial list, large type, product appears on scroll                                                | Image-led, studio-portfolio feel                                                |
| Product story | Each section is a different working surface (agent run, board, calendar, audit console)        | Narrative sections answering the owner's questions                                                   | Experiences and studios first, features second                                  |
| Strength      | Shows real software immediately; scales to every future module                                 | Most distinctive voice                                                                               | Strongest Roblox personality                                                    |
| Risk          | Can drift into generic "screenshot under headline"                                             | Hides the product too long; weak at 390 px                                                           | Depends on real customer artwork we are not authorised to use yet               |

Scored 1–5 against the brief's criteria:

| Criterion                  | A      | B      | C      |
| -------------------------- | ------ | ------ | ------ |
| Distinctive identity       | 3      | 5      | 4      |
| Visual quality             | 4      | 4      | 4      |
| Clarity of product message | 5      | 3      | 3      |
| Usability                  | 5      | 4      | 4      |
| Technical feasibility      | 5      | 4      | 3      |
| Responsive behaviour       | 4      | 3      | 4      |
| Scales to future features  | 5      | 3      | 3      |
| **Total**                  | **31** | **26** | **25** |

**Chosen: A, with B's voice.** The hero workspace opens on a _Studio Pulse_ briefing (B's strength) so it reads
as a decision surface rather than a dashboard screenshot. C's portfolio treatment is used where real,
authorised artwork exists: the Experiences section (live data only).

## Principles

1. The product is the illustration. No decorative graphics; every visual is a working surface.
2. One idea per section, each with a different composition: workspace, run timeline, board, calendar,
   audit console, permissions table. No repeated card grids.
3. Honest data. Every illustrative surface carries a "Sample data" badge. Live numbers come only from
   Roblox for authorised entries. Features that are not built are marked _In development_ or _Planned_.
4. Proposed is never shown as done. Agent actions read "Awaiting approval" until a person approves.
5. Colour means state. Green ok, coral attention, red critical; the accent is for focus and links only.

## Tokens (from `app/globals.css`, unchanged)

- Surfaces: `bg #09090b`, `bg-subtle`, `surface #111114`, `surface-2`, `surface-3`; lines `line`, `line-strong`.
- Text: `fg #f4f4f5`, `fg-2`, `fg-3`, `fg-4`.
- State: `ok`, `warn`, `danger`; severity scale `sev-*`; `accent #93a4f4` for focus only.
- Type: Geist for everything, Geist Mono for code, ids and timestamps. Classes `t-display`, `t-h2`,
  `t-h3`, `t-lead`, `t-eyebrow`.
- Radii: 4 / 6 / 8 / 10 px. Panels 10 px, controls 6 px, chips 4 px.

## Page structure

1. Hero: headline, one sentence, two actions; sample workspace (sidebar, Studio Pulse, release
   readiness, team activity, insight with evidence, proposed action awaiting approval).
2. Studios and experiences (live from Roblox; hidden when there is nothing authorised to show).
3. AI operations: one retention scenario through Observe → Investigate → Plan → Propose → Approve →
   Execute → Verify → Report.
4. Studio management: release board with tasks, owners, blockers and dates.
5. LiveOps: event calendar and an AI event proposal; activation marked as planned.
6. Guardian: the existing live audit console and the script checker.
7. Permissions: who can do what, what agents can never do.
8. Status, FAQ, call to action.

## Screenshots

`design/screenshots/01-before` and later passes, captured with Playwright (Edge) at 1920, 1440, 1024, 768
and 390 px wide.

## Review log

Pass 1 (`02-pass1`), problems found and fixed:

1. Page overflowed to 611 px at 390 wide: `sr-only` labels in the permissions table escaped an
   unpositioned scroll container. Scroll containers are now `relative`.
2. LiveOps calendar truncated names ("Co…") and shaded weekends unevenly. Rebuilt as one lane per item
   with a name column and a 14-day track.
3. Release panel in the hero had dead space. It now lists its blocking tasks.
4. Release board copy claimed two days of slack that its own dates contradict. Rewritten.
5. With one authorised game the showcase looked broken (one-name marquee, "1 / 1" stats, a lone tile in
   a four-column grid). Short lists now get a still studio row and a large featured card.

Pass 2 (`03-pass2`): header overflowed at 768 px with seven links, so the inline nav starts at `lg`;
the mobile menu stayed open after choosing an in-page link, so links close it on tap.

Final (`04-final`): 7 pages x 5 widths, all 200, no overflow, console errors or broken images. Browser
checks: anchors, header links, audit console filter, script checker error state, FAQ, experience link,
mobile menu, contact form validation.

Known limits: experience artwork uses Roblox's square icon because the showcase contract has no 16:9
thumbnail yet; the showcase needs the API, which needs Postgres and Redis to run locally.
