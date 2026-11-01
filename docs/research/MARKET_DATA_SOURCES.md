# Market tab: public data sources for trending Roblox experiences

Researched **2026-10-27** for the proposed "Market" tab (trending, top rising, top earning, rising genres, "worth a look for acquisition"). Read with `CLAUDE.md`, `docs/ROBLOX_API_CAPABILITIES.md` and ADR-0007. Research only; no code was changed.

Rules for this document:

- **Verified** means read on the cited page, or a live response fetched on 2026-10-27 (WebFetch; direct `curl` from this environment is blocked by the proxy).
- **UNVERIFIED** means no official page says it. Do not build on it without a spike.
- Nothing here needs a `.ROBLOSECURITY` cookie. Every recommended call is unauthenticated, or uses shipLua's own Open Cloud API key.

## 1. Summary

1. Public experience stats come from Roblox's **legacy web APIs** (`games.roblox.com`), not Open Cloud. They work without a cookie today, but Roblox says legacy APIs "can incorporate breaking changes without notice" and have "minimal stability guarantees" [LEGACY]. They have **no published rate limits**.
2. Discovery lists come from **`apis.roblox.com/explore-api`**, which backs roblox.com/charts. It is **not documented** on create.roblox.com (UNVERIFIED as a supported API). It returns "Top Trending", "Up-and-Coming", "Top Playing Now", "Top Earning", "Top Revisited" and others, with live counts.
3. **Earnings cannot be measured** for other studios' games. The only honest signal is the _rank_ in Roblox's own "Top Earning" chart. Any Robux or USD figure is a model output and must say so.
4. Open Cloud's `GET /cloud/v2/universes/{id}` returns names and dates but **no counts**. The Analytics Query API only covers universes the caller owns. Neither can power a market view.
5. Roblox has been tightening unauthenticated per-IP limits (2026-09-30 announcement, effective after Oct 19) [RL-TUNE]. Design for 429s, caching, and an endpoint going away.

## 2. Endpoints (public experience data)

All are `GET`. "Doc" says where the endpoint is described: **Official** means create.roblox.com reference, **Community** means only third-party lists or our own live probes.

| Data                                                                         | Endpoint                                                                                                                   | Auth                                         | Doc                                                                                                                                                                  | Limits                                                                                                         | Notes                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Playing now, visits, favorites, genre, created/updated, max players, creator | `https://games.roblox.com/v1/games?universeIds=1,2,...` (max **50** IDs)                                                   | None in practice                             | Official, tagged **Experimental** [GAMES-DOM]. The universes page lists cookie auth for it [UNIV]; the games domain page lists "None"                                | None published. 429 code 4, "retry with exponential backoff (start at 1s)" [UNIV]                              | Live probe returned `playing`, `visits`, `favoritedCount`, `genre`, `genre_l1`, `genre_l2`, `created`, `updated`, `maxPlayers`, `creator{id,name,type,hasVerifiedBadge}`. **Already used** by `packages/site/src/games-port.ts`.                                                                                                 |
| Up/down votes                                                                | `https://games.roblox.com/v1/games/votes?universeIds=...`                                                                  | None                                         | Official (no description) [GAMES-DOM]. A "Not Recommended" entry on the same page points to `/v1/games/{universeId}/votes`; which endpoint it replaces is UNVERIFIED | None published                                                                                                 | Live: `{"data":[{"id":..,"upVotes":..,"downVotes":..}]}`                                                                                                                                                                                                                                                                         |
| Favorites (single)                                                           | `https://games.roblox.com/v1/games/{universeId}/favorites/count`                                                           | None                                         | Official, Experimental                                                                                                                                               | None published                                                                                                 | Redundant with `favoritedCount` above. The two differed by ~0.5% in one probe (caching; UNVERIFIED)                                                                                                                                                                                                                              |
| Related games                                                                | `https://games.roblox.com/v1/games/recommendations/game/{universeId}`                                                      | None (domain page)                           | Official, Experimental                                                                                                                                               | None published                                                                                                 | Includes `totalUpVotes`/`totalDownVotes`. Useful to expand the tracked set                                                                                                                                                                                                                                                       |
| Games by creator                                                             | `https://games.roblox.com/v2/groups/{groupId}/games`, `/v2/users/{userId}/games`                                           | None                                         | Official                                                                                                                                                             | None published                                                                                                 | Expand from a studio to its other games                                                                                                                                                                                                                                                                                          |
| Place to universe                                                            | `https://apis.roblox.com/universes/v1/places/{placeId}/universe`                                                           | None                                         | Community; already used in `games-port.ts`                                                                                                                           | None published                                                                                                 | Turns a pasted game URL into a universe ID                                                                                                                                                                                                                                                                                       |
| Icons / thumbnails                                                           | `https://thumbnails.roblox.com/v1/games/icons?universeIds=...`, `/v1/games/multiget/thumbnails`                            | None                                         | Official [THUMB]                                                                                                                                                     | Per-cookie limits cut to 100-260/min after Oct 19; unauthenticated limits for these paths not stated [RL-TUNE] | Link the Roblox CDN URL and cache it; do not rehost images                                                                                                                                                                                                                                                                       |
| Chart list                                                                   | `https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=<uuid>`                                                        | None                                         | **Community only** (UNVERIFIED as supported)                                                                                                                         | None published                                                                                                 | Live: `filters_v5` (device, country), `top-trending`, `up-and-coming`, `top-playing-now`, `fun-with-friends`, ...                                                                                                                                                                                                                |
| Chart contents                                                               | `https://apis.roblox.com/explore-api/v1/get-sort-content?sessionId=<uuid>&sortId=<id>[&device=..&country=..&pageToken=..]` | None                                         | **Community only**                                                                                                                                                   | None published                                                                                                 | Live `top-earning`: 96 games; each has `universeId`, `rootPlaceId`, `name`, `playerCount`, `totalUpVotes`, `totalDownVotes`, `isSponsored`, `genreL1`, `contentMaturity`, plus `nextPageToken`. Also live: `up-and-coming` (94 games), `top-revisited` (93). `appliedFilters` echoed, e.g. `device=computer,age=all,country=all` |
| Universe metadata                                                            | `https://apis.roblox.com/cloud/v2/universes/{universe_id}`                                                                 | Open Cloud API key or OAuth; no scope listed | Official, **Stable** [UNIV]                                                                                                                                          | 100/min per key owner [UNIV]                                                                                   | Has `displayName`, `createTime`, `updateTime`, `visibility`, `ageRating`. **No** visits, playing, votes or genre. Whether it works for universes the key owner does not own is UNVERIFIED                                                                                                                                        |
| Own-game analytics                                                           | Analytics Query API                                                                                                        | API key / OAuth, `universe.analytics:read`   | Official, Beta                                                                                                                                                       | Submit 30/min, poll 3000/min                                                                                   | **Only universes the caller owns.** Never a market source                                                                                                                                                                                                                                                                        |

Not usable:

- `games.roblox.com/v1/games/list` and `/v1/games/sorts` are **not on** the current games domain page [GAMES-DOM]; explore-api replaced them (UNVERIFIED that they are fully removed). Do not use.
- `economycreatorstats` `/v1/universes/{id}/stats` is cookie-only and owner-only [UNIV]. Forbidden by ADR-0007.
- `/v1/games/multiget-place-details` is cookie-only [GAMES-DOM].

Request hygiene: send a descriptive `User-Agent` with a contact URL, keep one shared client with a token bucket, honor `retry-after` and `x-ratelimit-*` headers where present [RL], back off exponentially on 429 and 5xx, and stop a run when error rates rise. Roblox notes that "additional, undocumented limits may apply" [RL].

## 3. Discovering which universes to track

Official seeds (best signal-to-noise):

- Poll `get-sorts`, then `get-sort-content` for every `contentType: "Games"` sort, following `nextPageToken`. Do this for a few `device` and `country` filter values. Every universe seen enters the tracked set with the sort name, rank and filters stored as a chart observation. Roblox's own "Up-and-Coming" and "Top Trending" lists are the best early-growth seeds. Roblox does not publish how any chart is computed. Only "Top Playing Now" is defined by staff, as a real-time CCU ranking [DF-CHARTS]. Third-party descriptions (for example "Up-and-Coming = engagement growth", "Top Earning = Robux revenue" [PINKCROW]) are UNVERIFIED.
- Ranking is **personalized and filtered**: the API takes a `sessionId` and device, age and country filters. Store the filters with each observation and never present a rank as global.
- `isSponsored: true` entries are paid placements. Store the flag and exclude them from organic ranks.

Expansion:

- Recommendations (`/v1/games/recommendations/game/{id}`) and creator listings (`/v2/groups/{id}/games`) add neighbours of tracked games.
- User requests: let customers paste a game URL (place-to-universe call). Rolimon's offers a "Request Game" link [ROLI].
- A studio's own connected games are already known. Keep them out of the Market data path (section 5).

How competitors do it (from their public pages; methods mostly UNVERIFIED):

- **Rolimon's**: game list sortable by "Most Playing", "Most Visited", "Most Votes", "Highest Vote Score", filtered by genre, plus a "Request Game" link [ROLI]. Most game data scanned about every **10 minutes** on fixed marks; gamepass/badge stats daily. Charts: 10-minute (1 week), hourly (1 month), daily (full history). Tracks CCU, visits, likes, favorites, experimental playtime, passes, badges, places, servers. Revenue: not shown. Scanner abort after 90s per game [ROLI-DF].
- **RoWatcher**: claims ~9.0M tracked games, "updated every 5 minutes", and shows "revenue estimates" without a stated method [ROW]. Nine million suggests universe-ID enumeration. Do not copy that: it puts the heaviest load on undocumented endpoints.
- **RoMonitor Stats** (Silicon Digital Group Ltd): long-history tracker (back to ~2022 for big games), ranks studios by **all-time visits**, covers branded games/concerts, browser extension [ROMON][STATRO]. Monitors a curated set; others on request. Monetization only for owners who connect. Method for estimates UNVERIFIED.
- **RTrack / Gamebeast** (RTrack acquired January 2026): continuous scans of thousands of games (claims millions tracked); records player counts, visits, ratings, gamepass sales/prices, title/description changes [RTRACK][STEADY]. FAQ: Roblox API + site scraping + licensed anonymized third-party; no Gamebeast customer data in RTrack. Realtime ~1/min for games with players, ~5 min otherwise; general stats 15 min–daily by rank. Revenue estimates are proprietary (gamepass-based); label as estimates. Do not scrape; prefer documented/public batch endpoints with caching.
- **Bloxbiz**: ad/monetization platform for Roblox experiences; **no public market charts page** found (UNVERIFIED). Not a discovery/ranking peer for Market.
- **ShipLua approach (this doc)**: seed from explore-api charts + recommendations + creator lists + user paste/search; sample `games.roblox.com` in tiers with rate limits; store CCU/visits/favorites/likes snapshots; rank fastest 24h/7d CCU & visits, new & rising, top CCU from our indexes — never revenue as fact.

## 4. Revenue and "earnings": what is honest

What exists:

- Experience-level Robux revenue is visible only to the owner (Creator Analytics, cookie-only economy stats). The Analytics Query API covers only owned universes.
- **Roblox "Top Earning" chart rank** (explore-api `sortId=top-earning`): an ordinal signal from Roblox, with no amounts and an undisclosed method.
- Public proxies: CCU, daily visit deltas (from cumulative `visits`), favorites growth, like ratio, game pass and developer product price lists (owner-scoped in Open Cloud; public catalog reads UNVERIFIED), and Premium payouts (no public data).

How others label estimates:

- profitable.app: visits × conversion (default 2%) × average spend (150 R$) × 70% × DevEx $0.0038/R$. Labeled "estimates based on industry benchmarks", with "actual earnings depend on each game's specific monetization strategy". It suggests CCU ≈ 1/10-1/20 of daily visits [PROFIT].
- ROLearn: user-entered CCU and visits, "calibrated" by genre, labeled "projected", "not affiliated with Roblox Corporation" [ROLEARN].
- RoWatcher: "revenue estimates", method not stated [ROW].
- Official constants: DevEx 10,000 R$ = $38; creators "generally earn 70%" of in-experience Robux sales [EARN].

Recommendation:

- Ship **"Top earning" as Roblox's chart rank** ("#12 in Roblox Top Earning, US, computer, 27 Oct"). Never give a currency amount.
- If an estimate is added later, show a **wide range** (for example 5x low to high), label it "Model estimate, not Roblox data", show the formula and assumptions on hover, and never sort or alert on it as if it were measured.
- Do **not** calibrate estimates with customers' private revenue (Analytics Query or Creator Analytics) without explicit, separate consent. Creator Analytics _benchmarks_ must stay confidential under the Terms (section 5).

## 4a. Contact routes, passes and estimates (checked 2026-10-27)

- `GET apis.roblox.com/game-passes/v1/universes/{id}/game-passes?passView=Full&pageSize=100`: public, no cookie. Fields used: `isForSale`, `price`. Read weekly for the three most-played games per run.
- `GET apis.roblox.com/search-api/omni-search?searchQuery=..&sessionId=..&pageType=all` (checked 2026-10-28): the roblox.com search box, public, undocumented. Fields used: `searchResults[].contents[].universeId, rootPlaceId, name, isSponsored, contentType` (`Game`). Called only when a person searches, cached 10 minutes per query and capped at 20 searches a minute per API instance; hits join the tracked set and are sampled once.
- `GET groups.roblox.com/v1/groups/{id}`: public. Fields used: `memberCount`, `description`.
- Social-link lists (`games.roblox.com/v1/games/{id}/social-links/list`, `groups.roblox.com/v1/groups/{id}/social-links`) need a signed-in cookie, so they are **not used** (ADR-0007). Market shows only links written into the public game or group description, rebuilt from the handle, plus the group and game pages.
- Average visit length is an estimate by Little's law: average concurrent players x 1440 / visits gained per day. Rejoins count as visits, so it runs short. Shown as an estimate with its formula.
- Revenue stays unknown: the honest public signals are Roblox's own Top Earning chart rank and the game pass price list.
- Open Cloud `GET /cloud/v2/universes/{id}` may carry social links, but whether it reads universes the key's owner does not own is unverified; not used.

## 5. Terms of Use and legal position

Roblox Terms of Use (effective 1 Nov 2026, read 2026-10-27) [TOU]:

- No clause found that names scraping, crawling or automated collection. The User Terms were read in full; part of the Creator Terms did not render (UNVERIFIED there).
- 10.b(a) bars users from "lease, lend, sell, redistribute, or sublicense any part of the Services". 10.b(b) bars them from "copy, modify, distribute, publicly perform or display" the Services. Whether public metadata (counts, names) counts as "the Services" is a **legal question; UNVERIFIED**. The market for stats sites (Rolimon's, RoMonitor, RTrack) has run for years, but that shows tolerance, not permission.
- 10.b(c) bars circumventing technical protections. So: no IP rotation or proxy pools to dodge rate limits, and no spoofed sessions.
- 10.b(d) bars accessing the Services "for the purpose of using Virtual Content" for AI training. Do not feed collected names, descriptions or thumbnails into model training. Using a stored snapshot as data in a Claude prompt for a member's own analysis is a different act, but get legal sign-off.
- **Section 9 (Creator Analytics)**: benchmarking information must be kept confidential and used only to evaluate your own experience, never "publicly share, sell, publish or disseminate". The Market tab must never show peer benchmarks taken from customers' Creator Analytics.
- 6.a: no use of Roblox IP without separate permission. The name and logo guidelines bar implying partnership or endorsement and limit logo use to select partners [BRAND]. So: no Roblox logo, say "not affiliated with Roblox Corporation", and put no "Roblox" in the product name.

Community Standards ("Misusing Roblox Systems"): bars "bots or other automation that is programmed to run disruptive tasks" [CS]. A polite, rate-limited poller is not disruptive. Mass enumeration could be.

Creator Third-Party App Policy: referenced by OAuth registration [OAUTH-REG], but the policy text was not found (UNVERIFIED). This matters only if Market features use OAuth scopes. Recommended sources need none.

Third-party content: game names, descriptions and thumbnails are creators' UGC. Show them with attribution and a link to the game. Cache text; link images by CDN URL; honour removals (a universe that becomes private or deleted must disappear from public views).

**Before launch: get a lawyer's written read** on 10.b(a)/(b) for commercial display of public counts. Ask Roblox developer relations whether explore-api and `games.roblox.com/v1/games` may be polled by a commercial service. Neither question can be settled from public docs.

## 6. Sampling plan

Budget assumptions (UNVERIFIED, because no limit is published): stay under **~60 requests/min** total to `games.roblox.com` from one egress IP, plus **~10/min** to explore-api. Raise the limit only after observing 429 rates in production. One batch call covers 50 universes.

Tiers (re-tiered daily from the 7-day average CCU):

| Tier    | Rule                                          | Interval | Universes | Calls/min |
| ------- | --------------------------------------------- | -------- | --------- | --------- |
| Hot     | avg CCU ≥ 1,000, or in any chart today        | 10 min   | ~2,000    | 4         |
| Warm    | 100 ≤ avg CCU < 1,000                         | 30 min   | ~10,000   | ~7        |
| Cold    | 10 ≤ avg CCU < 100, or new/seeded             | 3 h      | ~40,000   | ~4.5      |
| Dormant | < 10 for 14 days                              | daily    | unlimited | small     |
| Charts  | all `get-sorts` games sorts × 3-6 filter sets | 30 min   | -         | < 2       |

That is ~50k universes at about 16 calls/min, well inside the assumed budget. Votes and favorites need only Warm-tier frequency or lower. Add ±20% jitter to intervals and spread batches evenly across the window.

Storage: one row per (universe, sampled_at) with `playing`, `visits`, `favorited_count`, `up_votes`, `down_votes`; one row per (sort_id, filters, rank, universe, observed_at, is_sponsored). Compact to hourly averages after 30 days and daily averages after 180 days. These are global (non-tenant) tables, so keep them out of tenant RLS and never join them to org data in a way that leaks which studio owns what.

### Growth metric (recommended)

- `A7` = time-weighted mean of `playing` over the last 7 days. `P7` = the same for days 8-14. Full weeks cancel weekday and weekend cycles.
- **Coverage**: require ≥ 70% of expected samples in _both_ windows. Otherwise show "insufficient data".
- **Before a comparable week exists** (built 2026-10-31): the 7-day lists rank a game on its last 24 hours against the 24 before, at half weight (`0.5 × ln((A1 + k) / (P1 + k))`), its opportunity score is computed from the day at confidence 0.5 and its momentum can only be emerging, declining or established. Cards and scores say which basis was used. A game with neither comparison stays unranked.
- **Trending rows need growth**: the Discover "Trending now" row requires ≥ 5% growth over the window, and Roblox's chart tops the row up only with games not known to be flat or shrinking. A large steady game is "Most popular", never "Trending".
- **Cadence**: the collector runs every 5 minutes; hot games are read every 10 minutes and quiet ones every 3 hours. Pages show "last read" and this cadence, so periodic scans are never presented as live monitoring.
- **Size floor**: rank only when `max(A7, P7) ≥ 100` CCU for "Top rising". Show 25-100 in a separate "Small but rising" list. Never rank below 25.
- **Score**: `growth = ln((A7 + k) / (P7 + k))` with `k = 50`. The shrink constant stops 2→20 CCU from beating 20k→40k. Display the plain `% change` and the absolute `ΔCCU` next to it.
- **Robustness**: also require the median daily peak to rise (not one spike from a YouTuber), and flag `updated` within the window as "update-driven".
- **Longer horizon**: the same formula with 28-day vs prior 28-day windows, labelled "monthly trend". Within 28 days of `created`, list games under "New" with `A7` only, because they have no prior window.
- **Daily visits** = difference of the cumulative `visits` between daily samples. Use it as a second growth signal. It lags and can jump (UNVERIFIED update cadence).
- **Rising genres**: sum `A7` and `P7` over `genre_l1` (then `genre_l2`) for tracked universes above the size floor, and apply the same score. Note that the panel covers only tracked games, not all of Roblox.

### "Worth buying" (acquisition signals)

Present it as a screen, not advice: sustained 28-day growth, stable CCU (low coefficient of variation), like ratio, favorites/visits ratio, update recency, game age and owner type (`creator.type` User vs Group). Ownership, sale status, revenue and code quality are **unknown**. Say so, and add "not financial advice". Do not scrape or contact owners automatically.

## 7. Must not claim

- No revenue, earnings, Robux, DevEx or "profit" numbers as facts. At most a labelled model range, and preferably Roblox's Top Earning _rank_.
- No "official", "Roblox-verified" or partnership wording; no Roblox logo; chart ranks are "as observed, for these filters, at this time".
- Not "all Roblox games". Coverage is "tracked experiences" with a count.
- Not real-time unless sampled in the last 10 minutes. Show the sample time.
- No peer benchmarks from Creator Analytics, and no customers' private analytics in market views.
- Not "unique players": `visits` counts sessions.

## Sources

| Key                      | URL                                                                                                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LEGACY                   | https://create.roblox.com/docs/cloud/legacy                                                                                                                                                                             |
| UNIV                     | https://create.roblox.com/docs/cloud/reference/features/universes.md                                                                                                                                                    |
| GAMES-DOM                | https://create.roblox.com/docs/cloud/reference/domains/games                                                                                                                                                            |
| RL                       | https://create.roblox.com/docs/cloud/reference/rate-limits.md                                                                                                                                                           |
| RL-TUNE                  | https://devforum.roblox.com/t/api-update-api-rate-limit-tuning/4906160 (2026-09-30)                                                                                                                                     |
| THUMB                    | thumbnails.roblox.com endpoints; see `docs/ROBLOX_API_CAPABILITIES.md`                                                                                                                                                  |
| DF-CHARTS                | https://devforum.roblox.com/t/introducing-top-playing-now-on-charts/3529809 (2025-03-05)                                                                                                                                |
| PINKCROW                 | https://pinkcrow.net/roblox-charts-a-complete-guide/ (third party, 2025-10-27)                                                                                                                                          |
| TOU                      | https://en.help.roblox.com/hc/en-us/articles/115004647846-Roblox-Terms-of-Use                                                                                                                                           |
| CS                       | https://about.roblox.com/community-standards                                                                                                                                                                            |
| BRAND                    | https://en.help.roblox.com/hc/articles/115001708126                                                                                                                                                                     |
| OAUTH-REG                | https://create.roblox.com/docs/cloud/auth/oauth2-registration.md                                                                                                                                                        |
| EARN                     | https://create.roblox.com/docs/production/earn-on-roblox                                                                                                                                                                |
| ROLI                     | https://www.rolimons.com/games                                                                                                                                                                                          |
| ROLI-DF                  | https://devforum.roblox.com/t/rolimons-game-analytics-free-statistics-for-roblox-games/491663                                                                                                                           |
| ROW                      | https://www.rowatcher.com/                                                                                                                                                                                              |
| ROMON                    | https://romonitorstats.com/                                                                                                                                                                                             |
| STATRO                   | https://statroblox.com/guides/roblox-analytics-tools                                                                                                                                                                    |
| RTRACK                   | https://www.businesswire.com/news/home/20260120181041/en ; https://www.rtrack.live/FAQs ; https://steady.dev/                                                                                                           |
| STEADY                   | https://steady.dev/ (RTrack portfolio write-up: scan cadence and fields)                                                                                                                                                |
| PROFIT                   | https://profitable.app/tools/roblox-revenue-calculator                                                                                                                                                                  |
| ROLEARN                  | https://rolearn.dev/simulator/how-it-works/                                                                                                                                                                             |
| Live probes (2026-10-27) | `games.roblox.com/v1/games?universeIds=994732206,383310974`, `/v1/games/votes`, `/v1/games/994732206/favorites/count`, `explore-api/v1/get-sorts`, `get-sort-content` (`top-earning`, `up-and-coming`, `top-revisited`) |
