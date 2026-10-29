# 05 — Security threat model and authorization design

Method: STRIDE per trust boundary, plus LLM-specific threats (OWASP Top 10 for LLM applications).
Owner: engineering. Reviewed at the start of every phase; new features add rows before code.

## 1. Assets

| Asset                                                             | Sensitivity                                      | Where                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| Roblox refresh tokens and API keys                                | Critical: grant access to customers' experiences | `encrypted_secrets` (envelope encrypted), worker memory briefly |
| LuaFlow session tokens                                            | High                                             | cookie in browser; SHA-256 hash in `sessions`                   |
| User passwords                                                    | High                                             | Argon2id hash only                                              |
| Customer source code (uploads, Studio reads)                      | High: proprietary                                | object storage (SSE), worker memory                             |
| Analytics and revenue data                                        | High: business-confidential                      | Postgres                                                        |
| Org membership and roles                                          | High: controls everything else                   | Postgres                                                        |
| KMS key, Stripe secret, Anthropic key, Roblox OAuth client secret | Critical                                         | secrets manager, injected as env at runtime                     |
| Audit log                                                         | High: forensic integrity                         | Postgres, append-only                                           |

## 2. Trust boundaries

```
[Browser] ──1── [API edge] ──2── [Domain services] ──3── [Postgres / Redis / S3]
                                     │
                                     4── [Worker] ──5── [Roblox Open Cloud]
                                               ├──6── [Anthropic API]
                                               └──7── [Companion on user device] ──8── [Roblox Studio MCP]
[Roblox / Stripe webhooks] ──9── [API edge]
```

Untrusted inputs: everything from the browser, webhook bodies until verified, every Roblox API response, uploaded place files and scripts, model output, companion/Studio tool output, and any web content.

## 3. Threats and mitigations

### Boundary 1: browser → API

| STRIDE | Threat                                              | Mitigation                                                                                                                                                                                                                                | Phase |
| ------ | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| S      | Credential stuffing / brute force                   | Argon2id (m=19 MiB, t=2, p=1, OWASP baseline); per-IP and per-account rate limits; progressive lockout (`failed_login_count`, `locked_until`); identical error and similar timing for unknown email vs wrong password (dummy hash verify) | 1     |
| S      | Session theft via XSS                               | `HttpOnly; Secure; SameSite=Lax` cookie; strict CSP from Next.js; no tokens in localStorage; React escaping; untrusted content (script excerpts, product names) rendered as text only                                                     | 1     |
| S      | Session fixation                                    | new random token on every login; tokens never accepted from URL                                                                                                                                                                           | 1     |
| T      | CSRF                                                | Origin allow-list on all unsafe methods + JSON-only bodies + synchronizer token (`x-csrf-token`) for authenticated requests                                                                                                               | 1     |
| R      | User denies changing a role / revoking a connection | `audit_logs` row in the same transaction, with actor, IP, user agent, request id                                                                                                                                                          | 1     |
| I      | Tenant data leak via IDOR                           | org id from route, membership required, every query filtered by `org_id`, composite FKs; cross-org returns 404; automated isolation tests per endpoint                                                                                    | 1     |
| I      | Account enumeration on signup/login                 | generic messages; signup of an existing email returns the same response shape (and, once mail exists, sends a "you already have an account" email)                                                                                        | 1     |
| I      | Verbose errors                                      | typed error filter; stack traces only in logs; production never returns internals                                                                                                                                                         | 1     |
| D      | Request floods                                      | rate limiting (Redis store in prod), body size limit (1 MB default), Fastify timeouts, CDN/WAF in front                                                                                                                                   | 1     |
| E      | Privilege escalation via role change                | policy engine: admins cannot grant/remove OWNER or change own role; last OWNER cannot be removed or demoted; tests for each                                                                                                               | 1     |
| E      | Mass assignment                                     | zod schemas with `.strict()`; services accept explicit fields only                                                                                                                                                                        | 1     |

### Boundary 3: services → data stores

| Threat               | Mitigation                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| SQL injection        | Prisma parameterized queries; raw SQL only via tagged templates, reviewed                                                                         |
| DB credential misuse | app role has no DDL rights in production; migrations use a separate role; `audit_logs` has `UPDATE`/`DELETE` revoked and a trigger rejecting them |
| Backup theft         | encrypted snapshots; secrets remain KMS-encrypted inside backups                                                                                  |
| Redis tampering      | Redis on private network with AUTH/TLS; job payloads re-validated with zod in workers; jobs carry ids only, never secrets                         |
| Object storage leak  | private buckets, SSE, presigned URLs ≤ 5 min after policy check, keys prefixed `org/{orgId}/` and checked                                         |

### Boundaries 4–5: worker → Roblox

| Threat                                 | Mitigation                                                                                                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Secret disclosure                      | envelope encryption with AAD bound to org + secret id; decrypted only inside worker for one call; never logged (logger redaction + `AccessCredential` with redacted `toJSON`/inspect); never returned by API       |
| Over-privileged credentials            | MVP requests read scopes only (`developer-product:read`, `game-pass:read`, `universe.analytics:read`, `openid`, `profile`); onboarding tells users to restrict API keys to the experience and LuaFlow's egress IPs |
| Refresh token race (single-use tokens) | per-connection lock around refresh; new refresh token persisted before the new access token is used                                                                                                                |
| Revocation not noticed                 | 401/403 from Roblox marks connection `REVOKED`/`DEGRADED` and alerts members; API keys introspected on each discovery run                                                                                          |
| Malicious or malformed provider data   | zod-parse every response; unknown fields ignored, missing fields treated as unknown not zero; string length caps; numbers as bigint where ids                                                                      |
| SSRF                                   | Roblox base URLs are constants, not user input; worker egress allow-list (`apis.roblox.com`, `api.anthropic.com`, storage endpoint) enforced at network layer                                                      |

### Boundary 6: worker → Anthropic (LLM threats)

| Threat                                                               | Mitigation                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prompt injection from scripts, product names, web pages, tool output | untrusted content placed in clearly delimited data blocks, never in the system prompt; the model has **no tool that changes permissions, approvals, budgets, or policy**; every proposed tool call goes through the deterministic policy engine; outputs validated with structured output schemas |
| Model self-approval / privilege escalation                           | approvals only via an authenticated human HTTP request; `AGENT` actors are rejected by the approval service; capability grants fixed at run creation by a human                                                                                                                                   |
| Excessive agency / runaway loops                                     | step, token, wall-clock and retry budgets enforced in code; one step per job; cancellation checked between steps                                                                                                                                                                                  |
| Data exfiltration through tool calls                                 | agent workers have network egress to Anthropic and storage only; no generic HTTP tool; tool arguments validated against allow-listed resource refs                                                                                                                                                |
| Sensitive data sent to the model                                     | only project data the run needs; secrets never placed in prompts (credentials resolved server-side at tool execution); org setting to disable AI features entirely                                                                                                                                |
| Hallucinated facts in recommendations                                | recommendations must cite evidence rows backed by stored data; model-originated items labeled `origin=MODEL`; Game DNA inferences stored with `MODEL_INFERENCE` provenance and `LOW` confidence until confirmed                                                                                   |
| Refusals and malformed responses                                     | `stop_reason` checked; refusal is a terminal step state with a clear message                                                                                                                                                                                                                      |

### Boundaries 7–8: companion and Studio MCP (post-MVP)

| Threat                                                     | Mitigation                                                                                                                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rogue backend command or stolen device token               | device registered with explicit user pairing; each tool request signed by the backend, bound to run id, tool, arguments hash and expiry; companion verifies signature and its own local allow-list |
| Agent edits production place                               | default environment is an isolated development copy; production-class capabilities require human approval in the web app and a confirmation on the device                                          |
| Studio MCP over-reach (it can read and modify open places) | companion exposes only a curated subset of MCP tools; input-simulation and asset-upload tools disabled by default                                                                                  |
| Malicious content returned from Studio                     | treated as untrusted data, same as above                                                                                                                                                           |

### Boundary 9: webhooks

| Threat                   | Mitigation                                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Forged webhook           | Stripe: official SDK signature verification on raw body. Roblox: `roblox-signature` HMAC-SHA256 over `t.rawBody`, Base64, constant-time compare |
| Replay                   | timestamp within 300 s and `webhook_events (provider, event_id)` uniqueness                                                                     |
| Processing amplification | verify first, enqueue, respond 2xx fast; processing is idempotent                                                                               |

## 4. Authorization design

1. **Authentication** resolves a `Principal` (`{ userId, sessionId }`) or none.
2. **Tenant context** is built from the route's `orgId` and the principal's membership. No membership → 404.
3. **Policy engine** (`packages/policy`) is a pure function:
   ```ts
   authorize({ actor, membership, action, resource?, context? }): { allow: true } | { allow: false; reason }
   ```
   - Actions are a closed TypeScript union; there is no wildcard.
   - Role rules come from the matrix in [04](./04-domain-boundaries-and-api-contracts.md#2-authorization-model).
   - Resource rules handle self-targeting (cannot change own role), last-owner protection, OWNER-only targets, and (later) environment class and approval separation.
   - Every denial is logged with its reason; security-relevant denials (role changes, connection actions) also go to `audit_logs` with `outcome=denied`.
4. **Defense in depth**: controllers use a `@RequireAction()` decorator so authorization cannot be forgotten silently, and services call `authorize` again for resource-level rules. A test enumerates all routes and fails if any tenant route lacks an action.
5. **Agents** act with a capability set granted at run creation (subset of the requesting user's permissions, never more). Each tool invocation is authorized as `(requesting user, run capabilities, environment, resource)`.

## 5. Secrets management

- Production: AWS KMS customer-managed key, one per environment; data keys per secret (AES-256-GCM). Rotation of the KMS key is automatic; re-encryption of data keys is a background job when a key version is retired.
- Development: `LOCAL_DEV_KMS_KEY` (32 random bytes, base64) through a `LocalDevKmsAdapter` that logs a warning and refuses to load when `NODE_ENV=production`.
- Revocation: on disconnect, LuaFlow calls Roblox revoke (OAuth), then overwrites ciphertext and sets `destroyed_at`.
- App-level secrets (DB URL, Stripe key, Anthropic key, Roblox client secret) come from the platform secrets manager; `packages/config` validates presence and never prints values.

## 6. Logging and audit

- pino with redact paths for `req.headers.cookie`, `authorization`, `x-api-key`, `x-csrf-token`, `set-cookie`, and any key named `password|token|secret|apiKey|refreshToken|accessToken|code_verifier|clientSecret`; plus a string scrubber for JWT-shaped and long base64 values.
- Audit log events (Phase 1): `auth.signup`, `auth.login.succeeded`, `auth.login.failed`, `auth.logout`, `auth.session.revoked`, `org.created`, `org.updated`, `org.member.role_changed`, `org.member.removed`, `org.invitation.created`, `org.invitation.revoked`, `org.invitation.accepted`, plus `outcome=denied` variants for privileged actions.
- Later: `connection.*`, `secret.decrypted` (sampled, worker), `audit.run.*`, `agent.approval.*`, `billing.*`.

## 7. CI security controls

- `pnpm audit --audit-level=high` (fails the build), Dependabot for npm and GitHub Actions.
- gitleaks secret scanning on every push and PR.
- CodeQL (JavaScript/TypeScript) once the repository is on GitHub.
- Lockfile required (`pnpm install --frozen-lockfile`), exact version pins.

## 8. Residual risks and open items

| Risk                                | Status                                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roblox OAuth is Beta and may change | adapters have contract tests; monitor docs; API-key path as fallback                                                                                 |
| 10-user OAuth cap before review     | business blocker for launch, tracked in plan                                                                                                         |
| RLS not in Phase 1                  | mitigated by composite FKs + repository filters + isolation tests; RLS in Phase 2                                                                    |
| Email delivery not in Phase 1       | email verification and password reset ship with the mailer in Phase 2; Phase 1 marks users unverified                                                |
| MFA                                 | TOTP + recovery codes live when `SHIPLUA_KMS_KEYS` is set; required for OWNER/ADMIN (and platform admin sessions)                                    |
| Pending two-step sign-in            | password-accepted challenge expires after 10 minutes (`MFA_CHALLENGE_TTL_MS`), single use, 5 guesses                                                 |
| New-device sign-in                  | email alert when a device+network (SHA-256 of user id, browser/OS family, /24 or /48) is unseen for 90 days; not on the first sign-in; max 3 per day |
| Passkeys                            | planned (WebAuthn sign-in and second factor); not built yet                                                                                          |
