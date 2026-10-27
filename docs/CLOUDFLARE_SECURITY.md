# Cloudflare and abuse protection

A small, practical plan. No service is immune to denial of service; the goal is to make abuse
expensive for attackers and cheap for us.

## Already in the code

| Control                                | Where                                                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Global rate limit per client           | `@fastify/rate-limit` in `apps/api/src/app.factory.ts` (`GLOBAL_RATE_LIMIT_PER_MINUTE`, default 300)                                      |
| Sign-in rate limit and account lockout | `apps/api/src/modules/auth/auth-rate-limit.ts` (`LOGIN_RATE_LIMIT_PER_MINUTE`, default 10)                                                |
| MCP server limit                       | 120 requests per minute (`apps/api/src/modules/mcp/mcp.controller.ts`)                                                                    |
| Public script check limit              | `scriptCheckRateLimit` (`apps/api/src/modules/public`)                                                                                    |
| Request size limits                    | JSON body limit, 512 KB plugin snapshots, upload cap                                                                                      |
| AI usage limits                        | 60 assistant runs and 60 AI reviews per workspace per month by default; agent runs capped at 12 tool calls, 8 model steps and 4 proposals |
| Real client address behind proxies     | `TRUST_PROXY_HOPS` (Render sets 2)                                                                                                        |

## Cloudflare in front of the site (after the domain move)

Free plan features that are enough for the beta:

1. **Proxy on** for `shiplua.com` and `www`, SSL **Full (strict)**, "Always use HTTPS" on.
2. **Bot Fight Mode** on.
3. **WAF managed rules**: the free managed ruleset is on by default when proxied.
4. **One rate-limiting rule** (Free includes one): path starts with `/v1/auth/` → 20 requests per
   10 seconds per IP → block for 1 minute. The API's own limits stay the main defence.
5. **Cache rules**: leave `/v1/*` and `/app/*` uncached; static `/_next/static/*` is cached by
   default.

Origin protection: Render services are reachable on their `onrender.com` address as well. That is
acceptable for the beta, because the API enforces its own limits and the API service itself is
private. If attacks bypass Cloudflare via the `onrender.com` address later, add a shared secret
header from Cloudflare and reject requests without it at the web service.

## Turnstile (free)

Cloudflare Turnstile is free with unlimited challenges (developers.cloudflare.com/turnstile/plans).
Use it only where bots cost us something:

- Sign-up (email) and the beta application form.
- Password reset requests.
- The contact form.
- The public script check, only if it starts being abused.

Not on sign-in for normal users, not inside the dashboard.

Server side: always verify the token with the Siteverify API
(`https://challenges.cloudflare.com/turnstile/v0/siteverify`), check `success`, the expected
`hostname` and `action`, and treat tokens as single use (they expire after 300 seconds). Use
separate site keys for local development and production. Implementation belongs with the auth
routes in `apps/api` and is not built yet.

## Cost protection

The expensive endpoints are AI (assistant, AI review, agents). They already have monthly caps per
workspace. Before paid plans, add:

- An owner-level kill switch that turns off hosted AI for everyone (environment variable or
  feature flag), for when spend spikes.
- A daily spend alert from the AI provider's console.
- A per-studio concurrency limit on agent runs (one running at a time is enough for the beta).
