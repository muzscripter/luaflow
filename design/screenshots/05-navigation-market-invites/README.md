# Playwright evidence

Captured in Chromium with Playwright at desktop (1440 px), mobile (390 px), and a short
640 px desktop viewport. `report.json` and `sphere-report.json` contain the assertions.

- `homepage-*`, `roadmap-*`, `signup-mobile`, `invite-og`: actual site pages and generated OG image.
- `dashboard-*`, `market-insights-*`, `billing-redemption-*`, `sidebar-light-short`, `admin-*`:
  local review account/studio. Beta redemption actually called the existing local endpoint and
  granted 300 promotional credits; the success message includes the server-returned expiry.
- Market has no collected observations in this local database. Its screenshots intentionally
  show the real missing-data state, without seeded or fictional Market figures. Unit tests cover
  stored-data calculations, source filtering and comparison eligibility.
- `experiences-desktop` shows the real site's unavailable-Roblox state in this environment.
- `experiences-fixture-*` exercises the **unchanged InfiniteMenu component** through the real
  ExperienceStage/ExperienceSphere wrappers. A temporary, local-only route supplies six clearly
  labelled interaction tiles (shipLua logo, zero players). This tests sticky scrolling, caption
  visibility, intro restoration and vertical touch handling without pretending to show live
  Roblox data. The route is removed before the commit and is not shipped.

The original hero copy is asserted exactly. Routes, signup and authentication remain present.
Live OAuth tokens/provider consoles and production Render deployment are not available to this
local smoke test; host/cookie/CORS behavior is covered by API/provider tests instead.
