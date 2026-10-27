# Deploying LuaFlow on Render

`render.yaml` at the repo root describes everything: the website (public), the API (private
service, reachable only inside Render), the worker, Postgres and Key Value (Redis). The website
forwards `/v1` to the API, so browsers only ever talk to one origin.

Expected cost on the plans in the file: about $27 a month (three Starter services at $7 and a
Basic Postgres at $6; Key Value is on the free plan).

## 1. Create everything

1. Sign in to Render with GitHub and allow access to `muzscripter/luaflow`.
2. New → **Blueprint** → pick the repo. Render reads `render.yaml` and lists the five resources.
3. It asks only for `NEXT_PUBLIC_API_ORIGIN` (Render does not prompt for `sync: false` values in an
   environment group). Enter a placeholder such as `https://luaflow-web.onrender.com`, then
   **Apply**. The API fails on this first deploy because the group is incomplete; that is expected.
4. Open Environment Groups → `luaflow-shared` → Edit and add `WEB_ORIGINS`, `APP_URL` and
   `API_PUBLIC_URL` with the same placeholder. Save, then **Manual sync** the Blueprint.
5. When `luaflow-web` is up, copy its real URL from its page and set it as the value of all four
   variables. Redeploy `luaflow-web` (the URL is read at build time) and `luaflow-api`.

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
