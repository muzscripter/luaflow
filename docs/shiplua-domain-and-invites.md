# shiplua.com, invites and beta credits

The canonical production origin is `https://shiplua.com`. `www.shiplua.com` redirects there.
`https://luaflow-web.onrender.com` continues serving the app and can start and finish OAuth
on its own host. Generated production invites, emails, app/share/install links, OG and canonical
URLs use shiplua.com. Existing unrelated preview origins remain configurable.

## Render settings

Set these in the existing Render services / `luaflow-shared` group, then redeploy API + worker
and rebuild web (Next embeds `NEXT_PUBLIC_*` at build time):

| Service / group                   | Variable                    | Value / action                                                                                                                   |
| --------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `luaflow-shared` (API and worker) | `WEB_ORIGINS`               | `https://shiplua.com,https://luaflow-web.onrender.com` (append approved preview origins if needed)                               |
| `luaflow-shared`                  | `APP_URL`                   | `https://shiplua.com` — emails, invites, checkout return links                                                                   |
| `luaflow-shared`                  | `WEB_URL`                   | If present, set `https://shiplua.com` or remove it; compatibility alias, `APP_URL` takes precedence                              |
| `luaflow-shared`                  | `API_PUBLIC_URL`            | `https://shiplua.com` — default callbacks, webhook/MCP URLs                                                                      |
| `luaflow-shared`                  | `ROBLOX_OAUTH_REDIRECT_URI` | If explicitly set, change to `https://shiplua.com/v1/connections/roblox/oauth/callback`; otherwise derived from `API_PUBLIC_URL` |
| `luaflow-shared`                  | `SESSION_COOKIE_SECURE`     | Keep `true`                                                                                                                      |
| `luaflow-api`                     | `TRUST_PROXY_HOPS`          | Keep `2` (Render → web proxy → API)                                                                                              |
| `luaflow-web`                     | `NEXT_PUBLIC_SITE_URL`      | `https://shiplua.com`                                                                                                            |
| `luaflow-web`                     | `SITE_URL`                  | If present, set `https://shiplua.com` or remove the old fallback                                                                 |
| `luaflow-web`                     | `NEXT_PUBLIC_API_ORIGIN`    | Unset / empty, then rebuild: browser requests use this host's `/v1` proxy                                                        |
| `luaflow-web`                     | `API_INTERNAL_URL`          | Keep the existing private `luaflow-api` hostport reference; do **not** set to shiplua.com                                        |

No new client IDs, client secrets, cookie-domain setting, or per-provider sign-in callback env
variables are required. Preserve configured Roblox/Google credentials. Do not set a cookie Domain:
`__Host-lf_session` requires Secure, Path=/ and no Domain. OAuth flow cookies are host-only,
HttpOnly, Secure and SameSite=Lax; callbacks and post-login redirects stay on the starting host.
Sessions are deliberately independent between these unrelated domains. Canonical links are
independent of the current session's callback host.

Production config includes both exact origins for CORS/CSRF. The web proxy overwrites the claimed
origin header; callbacks are restricted to the allowlist at the provider adapter. CSP allows
same-origin requests and both production origins. No wildcard credentialed origins are added.

## OAuth provider consoles — register all exact URIs

Roblox Creator Dashboard → existing confidential OAuth client → redirect URIs:

- `https://shiplua.com/v1/auth/oauth/roblox/callback`
- `https://luaflow-web.onrender.com/v1/auth/oauth/roblox/callback`
- `https://shiplua.com/v1/connections/roblox/oauth/callback`
- `https://luaflow-web.onrender.com/v1/connections/roblox/oauth/callback`

Google Cloud Console → existing OAuth web client → Authorized redirect URIs:

- `https://shiplua.com/v1/auth/oauth/google/callback`
- `https://luaflow-web.onrender.com/v1/auth/oauth/google/callback`

If Google Authorized JavaScript origins are configured, include `https://shiplua.com` and retain
`https://luaflow-web.onrender.com`. No callback on `www` is needed: redirect to the apex before
starting OAuth. Keep development/preview callbacks only if still used. Update app homepage,
privacy and terms URLs to the shiplua.com equivalents. Console settings require an operator;
this PR does not change live Render or OAuth accounts.

## Admin: Invites & beta

An invite allows account creation. Default limit is **one person**; admins can set max people,
expiry, email lock, label, included credits and an optional target studio + non-owner studio role.
Blank studio retains account-only behavior. A conditional update in the signup transaction claims
one use; expired, turned-off, email-mismatched and exhausted invites fail server-side. Failed
signup rolls back the claim and membership. The list shows people used/max and Turn off.

Included credits are snapshotted per successful invited account. They go to the optional target
studio, or one studio that the person owns, when that studio first opens billing. The claim and
credit ledger grant are atomic and retry-safe, including concurrent billing access in two studios.
Promotional credits expire 90 days after grant. Existing invites migrate to zero included credits;
existing max-use limits are preserved. Owner role is excluded, matching existing studio invite links.

A beta code is separate: promotional credits redeemed **per studio**, once per studio across beta
codes. Its maximum counts distinct studios, not people. Existing beta redemption endpoint and
credit expiry rules remain in use.

## Where to redeem

- Signup and OAuth signup completion: optional **Have a beta code?** field. It is saved in this
  browser tab through onboarding; it does not bypass invite-only signup or grant credits before a
  workspace exists. A workspace banner links to Billing. Storage-disabled browsers can re-enter
  the code there.
- Workspace **Settings → Billing → Redeem a code** (also available on Plan and billing). The
  carried code is prefilled; confirm **Redeem**. This calls the existing
  `POST /v1/orgs/:orgId/billing/redeem` endpoint with the current workspace and CSRF token.
- The result shows the exact credits granted and expiry date returned by the server. Errors
  remain visible; no grant is shown until redemption succeeds. Owner/admin billing permissions
  still apply. A successful redemption clears the carried code; logout clears it too.

Signup invite links have dedicated OG/Twitter metadata and a dark Geist/blue image, titled
“You're invited to shipLua”. Tokens are never echoed into metadata or the image URL.

## Market and roadmap

`/app/:org/market/insights` reads stored non-demo Market observations. It reports top games with
player readings under one hour old and lifetime visits, plus rising averages and genre comparisons
with coverage/history checks. The homepage reads the same public-data-only service. No new external
collector, revenue estimates or fabricated trend series are introduced. Empty/stale history stays
unavailable. Collection cadence and source configuration stay unchanged.

Q1–Q4 on `/roadmap` group the four phases in `docs/ai-gameops-roadmap.md` §5. The source does not
assign quarterly dates, so the UI explicitly has no assigned year or delivery commitment. The
November 25, 2026 Phase 1 launch target remains the only dated goal.
