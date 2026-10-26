# Deploying LuaFlow on Railway

One Railway project runs everything: Postgres, Redis, the API, the worker and the website. The API
and worker have no public address; the website forwards `/v1` to the API over Railway's private
network, so browsers only ever talk to one origin.

## 1. Create the project

1. In Railway, create a project from the GitHub repo `muzscripter/luaflow`.
2. Add a **PostgreSQL** database and a **Redis** database to the project (New → Database).
3. Create three services from the same repo and name them exactly `api`, `worker` and `web`.
   For each, open Settings and set **Config-as-code path**:
   - `api` → `deploy/railway/api.json`
   - `worker` → `deploy/railway/worker.json`
   - `web` → `deploy/railway/web.json`
4. On `web` only, open Settings → Networking → **Generate domain** (port 3000). Leave `api` and
   `worker` without a public domain.

## 2. Shared secret

Project Settings → Shared Variables → add `APP_DB_PASSWORD`, a random value of at least 32
characters (`openssl rand -base64 32`). It is the password of the restricted `luaflow_app`
database role and is never shown in logs.

## 3. Variables

`${{...}}` are Railway reference variables; paste them as written.

### api

```
NODE_ENV=production
PORT=4000
API_HOST=::
API_PORT=4000
DATABASE_URL=postgresql://luaflow_app:${{shared.APP_DB_PASSWORD}}@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/${{Postgres.PGDATABASE}}
MIGRATION_DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
WEB_ORIGINS=https://${{web.RAILWAY_PUBLIC_DOMAIN}}
APP_URL=https://${{web.RAILWAY_PUBLIC_DOMAIN}}
API_PUBLIC_URL=https://${{web.RAILWAY_PUBLIC_DOMAIN}}
SESSION_COOKIE_SECURE=true
TRUST_PROXY_HOPS=2
```

`TRUST_PROXY_HOPS=2` trusts Railway's edge and the website's forwarder, so rate limits see the
real client address. Change it only if the network path changes.

### worker

```
NODE_ENV=production
DATABASE_URL=${{api.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
WEB_ORIGINS=${{api.WEB_ORIGINS}}
APP_URL=${{api.APP_URL}}
API_PUBLIC_URL=${{api.API_PUBLIC_URL}}
SESSION_COOKIE_SECURE=true
```

### web

```
NODE_ENV=production
PORT=3000
NEXT_PUBLIC_API_ORIGIN=https://${{RAILWAY_PUBLIC_DOMAIN}}
API_INTERNAL_URL=http://${{api.RAILWAY_PRIVATE_DOMAIN}}:4000
```

`NEXT_PUBLIC_API_ORIGIN` is read at build time, so redeploy `web` after changing it.

### Optional

- Contact page: `CONTACT_INBOX` on `api` (the address that receives contact-page messages; also
  needs `SMTP_URL` and `MAIL_FROM`). Messages are always stored in the `contact_messages` table,
  which the app can write but not read; read them with the owner role.

- Email: `SMTP_URL` and `MAIL_FROM` on `api` and `worker`. Without them, sign-up works but
  verification and reset emails are not sent.
- Assistant and AI review: `ANTHROPIC_API_KEY` on `api` and `worker`.
- Roblox sign-in: `ROBLOX_OAUTH_CLIENT_ID` and `ROBLOX_OAUTH_CLIENT_SECRET` on `api` and `worker`,
  and add `https://<web domain>/v1/connections/roblox/oauth/callback` as a redirect URI in the
  Roblox OAuth app.

## 4. What happens on each deploy

Before the new `api` version starts, Railway runs `scripts/db-provision.mjs` (creates or updates
the `luaflow_app` role as a non-superuser that cannot bypass row-level security), then
`prisma migrate deploy` as the schema owner. The API refuses to start if it is connected as a
role that can bypass row-level security.

## 5. Not available in production yet

Features that store secrets need a managed key service, and there is no adapter for one yet.
Until there is, two-step sign-in, Roblox connections (and so game health) and AI script review are
switched off and say so in the app. Script audits, the Studio plugin, history, team, feedback and
the dashboard work.
