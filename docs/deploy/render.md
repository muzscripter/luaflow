# Deploying LuaFlow on Render

`render.yaml` at the repo root describes everything: the website (public), the API (private
service, reachable only inside Render), the worker, Postgres and Key Value (Redis). The website
forwards `/v1` to the API, so browsers only ever talk to one origin.

Expected cost on the plans in the file: about $27 a month (three Starter services at $7 and a
Basic Postgres at $6; Key Value is on the free plan).

## 1. Create everything

1. Sign in to Render with GitHub and allow access to `muzscripter/luaflow`.
2. New → **Blueprint** → pick the repo. Render reads `render.yaml` and lists the five resources.
3. Render asks for `sync: false` values that are not in an environment group: `NEXT_PUBLIC_API_ORIGIN`
   and `NEXT_PUBLIC_SITE_URL`. Leave `NEXT_PUBLIC_API_ORIGIN` **empty** (the browser calls the
   website, which forwards `/v1`). Do not enter `http://localhost:4000`. Set `NEXT_PUBLIC_SITE_URL`
   to `https://shiplua.com`, then **Apply**. The API fails
   on this first deploy because the group is incomplete; that is expected.
4. Open Environment Groups → `luaflow-shared` → Edit and add `APP_URL` and `API_PUBLIC_URL` as `https://shiplua.com`, and
   `WEB_ORIGINS` as `https://shiplua.com,https://luaflow-web.onrender.com`. Save, then **Manual sync** the Blueprint.
5. Keep `APP_URL`, `API_PUBLIC_URL` and `NEXT_PUBLIC_SITE_URL` set to `https://shiplua.com`.
   Keep both public hosts in `WEB_ORIGINS`. Leave `NEXT_PUBLIC_API_ORIGIN` empty. Redeploy
   `luaflow-web` (public `NEXT_PUBLIC_*` values are read at build time) and `luaflow-api`.

## 2. What happens on each API deploy

Before the new API version starts, Render runs the pre-deploy command:

1. `scripts/with-app-db-url.mjs` builds `DATABASE_URL` for the restricted `luaflow_app` role from
   the owner connection string and the generated `APP_DB_PASSWORD`.
2. `scripts/db-provision.mjs` creates that role (no superuser, no row-level-security bypass) or
   updates its password, and refuses to continue if it could bypass row-level security.
3. `prisma migrate deploy` runs as the database owner.

The API and worker then connect as `luaflow_app`; the API refuses to start as any role that can
bypass row-level security. Creating the role needs the owner to have `CREATEROLE`, which Render's
database owner is expected to have (unverified until the first deploy; the pre-deploy log says
so clearly if not).

The worker runs the same pre-deploy, so a worker-only deploy still migrates, and a parallel deploy
does not apply a migration twice (Prisma holds a lock). Migrations must stay additive: new columns
nullable or defaulted, no drop or rewrite of a column the previous version still reads. Render
rollback does not undo a migration.

## 2a. Safer deploys (dashboard)

`render.yaml` deploys on commit (`autoDeployTrigger: commit`) and health-checks the website at
`/healthz` so a paid web deploy can switch with no downtime. Do not use `checksPass` while
GitHub Actions minutes are unavailable — that gate would block every deploy. Private services
only get a TCP check; `/v1/health/ready` is there for you to call, not for Render's HTTP probe.

These are not in the Blueprint, because setting `branch` in `render.yaml` makes pull-request
previews build that branch instead of the PR:

1. Create a `release` branch and protect it on GitHub. CI already runs on `release` when Actions
   minutes are available; until then, verify locally before merging.
2. In the Render dashboard, set the branch of `luaflow-web`, `luaflow-api` and `luaflow-worker`
   to `release`. Until you do, they keep deploying the branch they were created from
   (`ops-combined`) on each commit.
3. Pull-request previews are `manual` (open one from the PR in Render). `sync: false` secrets are
   not copied into a preview: set `WEB_ORIGINS`, `APP_URL`, `API_PUBLIC_URL` and `SHIPLUA_KMS_KEYS`
   on the preview before it can sign anyone in. Switch `previews.generation` to `automatic` only
   if you want a full paid stack for every pull request (it expires after 3 days).
4. One instance is enough for zero-downtime on the website. A second instance is optional
   redundancy and doubles that service's price; change it in the dashboard if you want it.
5. After you sync this Blueprint, confirm the website health check path is `/healthz` and that
   auto-deploy is "On commit" (not "After CI checks pass").

Sign-in methods are email and password, Roblox, and passkeys. Google sign-in was removed:
delete `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` from `luaflow-shared` if set.
Passkeys are bound to the host of `APP_URL`, so passkeys made on one site do not work on another.

## 3. Optional settings

Add these to the `luaflow-shared` group:

- Error reporting: `SENTRY_DSN` (a Sentry project DSN). The API, worker and website server
  then send unexpected errors to Sentry, tagged with the service and the deployed commit. Only
  errors go out (no tracing), without request bodies, headers, cookies, query strings or user
  data. The browser sends nothing. Leave it unset to keep reporting off.
- Email: `SMTP_URL` and `MAIL_FROM`. Without them sign-up works, but verification, reset and
  contact emails are not sent.
- Contact page: `CONTACT_INBOX`, the address that receives contact-page messages. Messages are
  always stored in `contact_messages`, which the app can write but not read.
- Assistant and AI review: `ANTHROPIC_API_KEY`.
- Roblox OAuth (connections + optional sign-in): `ROBLOX_OAUTH_CLIENT_ID`,
  `ROBLOX_OAUTH_CLIENT_SECRET`. Optional override: `ROBLOX_OAUTH_REDIRECT_URI` (defaults to
  `${API_PUBLIC_URL}/v1/connections/roblox/oauth/callback`).
- After Roblox publishes the OAuth app past the 10-user private beta: set
  `ROBLOX_OAUTH_REVIEWED=true` so `/security` flips Roblox access from Pending Roblox approval
  to Live. Encryption and connections work before that; the flag is the marketing badge only.

## 4. Key service for stored secrets

Two-step sign-in, Roblox connections (game analytics, game health) and AI script review store
secrets encrypted per studio. They need `SHIPLUA_KMS_KEYS` in the `luaflow-shared` group: 32
random bytes, base64. Generate it on your own computer and paste it straight into Render; never
put it in chat, Git or the database. Production refuses to boot without it.

- macOS/Linux: `openssl rand -base64 32`
- Windows PowerShell:
  `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)`

The key wraps a fresh data key for every secret; envelopes record which key wrapped them. Losing
the key means stored Roblox connections and authenticator apps have to be set up again, so keep a
copy in a password manager. To rotate, put the new key first and keep the old one after a comma
(`new,old`) until secrets have been re-saved.

**Is this acceptable for production vs AWS KMS?** Yes for launch: `SecretKeyKms` holds master keys
only in the Render secret (separate from Postgres), newest key encrypts, older keys decrypt for
rotation, and AAD binds each envelope to the org/user + secret id. It is not FIPS-managed HSM
isolation; a managed AWS KMS adapter can replace it later without changing stored envelope formats.
Do not put `LOCAL_DEV_KMS_KEY` in production (refused at boot).

When `SHIPLUA_KMS_KEYS` is set: two-factor is Live on `/security`, Settings → Account can enroll,
and Roblox tokens encrypt. Without it (non-prod only): Settings and Integrations say the key
service is missing; MFA setup and connect refuse with a clear error.

## 5. Roblox Creator Dashboard checklist (owner)

1. Open [Creator Dashboard → OAuth 2.0 apps](https://create.roblox.com/dashboard/credentials)
   (ID-verified Roblox account required to register).
2. Create or edit the shipLua confidential client. Category must cover the scopes you request;
   Roblox does not approve scopes for planned future features.
3. Register redirect URIs (exact match, https, ≤10 URLs, ≤256 chars each):
   - Connection: `https://<web domain>/v1/connections/roblox/oauth/callback`
   - Sign-in: `https://<web domain>/v1/auth/oauth/roblox/callback`
4. Request read scopes used today: `openid`, `profile`, `universe.analytics:read`,
   `game-pass:read`, `developer-product:read`. Justify each in the review form.
5. Privacy policy and terms URLs: `https://<web domain>/privacy` and
   `https://<web domain>/terms` (lawyer review still on the launch checklist).
6. Submit app review with a ≤1 minute public demo video. Until approved the app stays private
   with a **10 unique user** cap.
7. Put `ROBLOX_OAUTH_CLIENT_ID` and `ROBLOX_OAUTH_CLIENT_SECRET` in `luaflow-shared` (never in
   chat or git). Redeploy API + worker.
8. When Roblox marks the app published / past the cap, set `ROBLOX_OAUTH_REVIEWED=true` and
   redeploy so `/security` shows Roblox access as Live.

## 6. Node version and session cookies

- Every service sets `NODE_VERSION=22.23.4` (Oct 2026 security release). The repo also pins
  `.nvmrc`, `.node-version`, and `package.json` `engines.node` to `>=22.23.4`. After a Blueprint
  sync, confirm each of `luaflow-web`, `luaflow-api` and `luaflow-worker` shows that version on
  its Environment page (or redeploy once so the new value is picked up).
- `SESSION_COOKIE_SECURE=true` lives in the `luaflow-shared` group. Production refuses to boot
  without it. The API then issues `__Host-lf_session` with `HttpOnly`, `Secure`, `SameSite=Lax`,
  `Path=/`, and no `Domain`.

## 7. Proxy trust hops (rate limits)

`TRUST_PROXY_HOPS=3` on `luaflow-api`. Browser traffic reaches the private API as:

`client → Cloudflare → Render load balancer → Next (website rewrite) → API`

The API’s socket peer is Next. Cloudflare and Render append to `X-Forwarded-For`, so the real
client is the third address from the right. Left-hand spoofed entries stay untrusted. An e2e test
(`apps/api/test/proxy-trust.e2e.test.ts`) locks this hop count. If you put another proxy in front
(or drop Cloudflare), recount and update the Blueprint value.

## 8. After merge: what “live” means

| Control                       | Live when                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| Two-factor (TOTP + recovery)  | `SHIPLUA_KMS_KEYS` set; users enroll under Settings → Account; OWNER/ADMIN required |
| Encrypted Roblox connections  | `SHIPLUA_KMS_KEYS` + `ROBLOX_OAUTH_CLIENT_ID` / `ROBLOX_OAUTH_CLIENT_SECRET`        |
| `/security` Roblox badge Live | Above, plus `ROBLOX_OAUTH_REVIEWED=true` after Roblox finishes review               |

Custom-domain migration checklist: [shiplua-domain-and-invites.md](shiplua-domain-and-invites.md).
