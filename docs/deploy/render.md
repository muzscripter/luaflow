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
   to `https://luaflow-web.onrender.com` until `shiplua.com` has DNS, then **Apply**. The API fails
   on this first deploy because the group is incomplete; that is expected.
4. Open Environment Groups → `luaflow-shared` → Edit and add `WEB_ORIGINS`, `APP_URL` and
   `API_PUBLIC_URL` with the same public site URL. Save, then **Manual sync** the Blueprint.
5. When `luaflow-web` is up, copy its real URL from its page and set it as `WEB_ORIGINS`, `APP_URL`,
   `API_PUBLIC_URL` and `NEXT_PUBLIC_SITE_URL`. Leave `NEXT_PUBLIC_API_ORIGIN` empty. Redeploy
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

`render.yaml` waits for GitHub CI (`autoDeployTrigger: checksPass`) and health-checks the website
at `/healthz` so a paid web deploy can switch with no downtime. Private services only get a TCP
check; `/v1/health/ready` is there for you to call, not for Render's HTTP probe.

These are not in the Blueprint, because setting `branch` in `render.yaml` makes pull-request
previews build that branch instead of the PR:

1. Create a `release` branch and protect it on GitHub (require the CI check). CI already runs on
   `release`.
2. In the Render dashboard, set the branch of `luaflow-web`, `luaflow-api` and `luaflow-worker`
   to `release`. Until you do, they keep deploying the branch they were created from
   (`ops-combined`) after CI passes.
3. Pull-request previews are `manual` (open one from the PR in Render). `sync: false` secrets are
   not copied into a preview: set `WEB_ORIGINS`, `APP_URL`, `API_PUBLIC_URL` and `SHIPLUA_KMS_KEYS`
   on the preview before it can sign anyone in. Switch `previews.generation` to `automatic` only
   if you want a full paid stack for every pull request (it expires after 3 days).
4. One instance is enough for zero-downtime on the website. A second instance is optional
   redundancy and doubles that service's price; change it in the dashboard if you want it.
5. After you sync this Blueprint, confirm the website health check path is `/healthz` and that
   auto-deploy is "After CI checks pass".

Google sign-in appears on both Log in and Create account. It stays switched off until
`GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` are set in `luaflow-shared`. Register
`https://<site>/v1/auth/oauth/google/callback` on the Google client. The live API currently
advertises only Roblox (`GET /v1/auth/providers`).

## 3. Optional settings

Add these to the `luaflow-shared` group:

- Email: `SMTP_URL` and `MAIL_FROM`. Without them sign-up works, but verification, reset and
  contact emails are not sent.
- Contact page: `CONTACT_INBOX`, the address that receives contact-page messages. Messages are
  always stored in `contact_messages`, which the app can write but not read.
- Assistant and AI review: `ANTHROPIC_API_KEY`.
- Roblox sign-in: `ROBLOX_OAUTH_CLIENT_ID` and `ROBLOX_OAUTH_CLIENT_SECRET`, and add
  `https://<web domain>/v1/connections/roblox/oauth/callback` as a redirect URI in the Roblox app.

## 4. Key service for stored secrets

Two-step sign-in, Roblox connections (game analytics, game health) and AI script review store
secrets encrypted per studio. They need `SHIPLUA_KMS_KEYS` in the `luaflow-shared` group: 32
random bytes, base64. Generate it on your own computer and paste it straight into Render; never
put it in chat, Git or the database.

- macOS/Linux: `openssl rand -base64 32`
- Windows PowerShell:
  `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)`

The key wraps a fresh data key for every secret; envelopes record which key wrapped them. Losing
the key means stored Roblox connections and authenticator apps have to be set up again, so keep a
copy in a password manager. To rotate, put the new key first and keep the old one after a comma
(`new,old`) until secrets have been re-saved. A managed KMS (for example AWS KMS) can replace it
later without changing stored data formats.

Roblox connections also need the connection callback registered in the Roblox OAuth app:
`https://<web domain>/v1/connections/roblox/oauth/callback` (sign-in uses a different callback,
`/v1/auth/oauth/roblox/callback`).
