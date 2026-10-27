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

## 4. Not available in production yet

Features that store secrets need a managed key service, and there is no adapter for one yet.
Until there is, two-step sign-in, Roblox connections (and so game health) and AI script review are
switched off and say so in the app.
