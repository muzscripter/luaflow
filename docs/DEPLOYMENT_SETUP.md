# Deployment setup

How shipLua runs today and how to move it to its own domain. Creating the services is covered in
[deploy/render.md](deploy/render.md); this page covers what comes after.

## What runs today

From `render.yaml`:

| Service          | Render type       | Plan        | Notes                                                                                      |
| ---------------- | ----------------- | ----------- | ------------------------------------------------------------------------------------------ |
| `luaflow-web`    | Web service       | Starter     | Public site and app. Forwards `/v1` to the API. Health check `/healthz`. Deploys after CI. |
| `luaflow-api`    | Private service   | Starter     | Runs migrations before each deploy (`preDeployCommand`)                                    |
| `luaflow-worker` | Background worker | Starter     | BullMQ jobs: audits, AI review, agent schedules                                            |
| `luaflow-db`     | Postgres 16       | basic-256mb |                                                                                            |
| `luaflow-redis`  | Key Value         | Free        | Queues                                                                                     |

Render Starter services are listed at $7 per month each and Postgres basic-256mb at about $6 per
month (render.com/pricing), so the current stack is roughly **$27 per month** before AI and email.
Check the Render billing page for the exact figure on your account.

The browser always talks to the site's own origin: in production, `/v1` is forwarded by
`apps/web/proxy.ts` to the private API, so `NEXT_PUBLIC_API_ORIGIN` stays unset. Do not set it to
`http://localhost:4000` on Render. `NEXT_PUBLIC_SITE_URL` is the canonical origin (the live Render
URL until `https://shiplua.com` resolves) and is read when the website is built.

## Domain plan

Keep it to one domain. Everything already lives behind one public service:

| Address              | What                                         |
| -------------------- | -------------------------------------------- |
| `shiplua.com`        | Website and app (`/app`)                     |
| `www.shiplua.com`    | Redirects to `shiplua.com`                   |
| `shiplua.com/v1/mcp` | MCP server for Claude Code, Codex and Cursor |
| `status.shiplua.com` | Later, only if a hosted status page is added |

Separate `app.` or `docs.` subdomains would add DNS, cookies and OAuth callbacks to manage with no
benefit today.

Registry lookups (RDAP) on 27 October 2026 showed `shiplua.com`, `shiplua.dev` and `shiplua.app`
as not registered. `.io` and `.gg` registries do not answer that lookup, so check them at a
registrar. A registry lookup is not a trademark search.

## Moving to the domain (owner action, in this order)

1. **Buy the domain.** Cloudflare Registrar sells at cost with no markup and puts DNS on
   Cloudflare, which the security plan uses anyway ([CLOUDFLARE_SECURITY.md](CLOUDFLARE_SECURITY.md)).
2. **Add the custom domain in Render.** `luaflow-web` > Settings > Custom Domains > add
   `shiplua.com` and `www.shiplua.com`. Render shows the DNS records to create and issues the
   HTTPS certificate itself.
3. **Create the DNS records in Cloudflare** exactly as Render shows them. Leave the Cloudflare
   proxy (orange cloud) **off** until Render shows the domain as verified and the certificate as
   issued, then turn it on with SSL mode **Full (strict)**.
4. **Update the environment group `luaflow-shared`.** Set `APP_URL`, `API_PUBLIC_URL` and
   `WEB_ORIGINS` to `https://shiplua.com`. The API and worker redeploy by themselves.
5. **Update OAuth apps.** Add (do not replace yet) these redirect URLs:
   - Roblox sign-in: `https://shiplua.com/v1/auth/oauth/roblox/callback`
   - Roblox connection: `https://shiplua.com/v1/connections/roblox/oauth/callback`
   - Google, if added later: `https://shiplua.com/v1/auth/oauth/google/callback`
6. **Test on the new domain:** sign up, sign in with Roblox, run a script check, create an MCP token
   and connect Claude Code with the new `/v1/mcp` URL.
7. **Keep the old address working.** `luaflow-web.onrender.com` keeps serving the same app, so
   existing MCP setups and plugin installs keep working. Tell users to update their MCP URL; remove
   the old OAuth redirect URLs only after a few weeks.

Sessions are cookies on the domain they were created on, so people sign in once more on the new
domain. Nothing is lost.

## Staging

Not needed yet. When paid plans launch, add a second Render environment from the same blueprint
with its own database and Stripe test keys, deployed from a `staging` branch.

## Rollback

Render keeps previous deploys: service > Events > pick the last good deploy > Rollback. Database
migrations are forward-only, so a rollback of the API after a migration needs the migration to be
backward compatible. Keep migrations additive (new columns nullable or defaulted), as they are today.

## Backups

Render Postgres on paid plans takes daily backups. Before launch, restore one into a scratch
database and open it once, to prove the backup actually works.
