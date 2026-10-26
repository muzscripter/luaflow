# ADR-0003: Opaque, database-backed sessions instead of JWTs

Status: Accepted (2026-10-26)

## Context

The dashboard is a first-party web app on one site. We need instant revocation (logout everywhere, role removal, incident response).

## Decision

32-byte random session tokens in an `HttpOnly; Secure; SameSite=Lax` cookie. Only the SHA-256 hash is stored. Absolute lifetime 30 days, idle timeout 7 days, sliding `last_seen_at` updated at most once a minute. A per-session CSRF token protects unsafe requests together with an Origin allow-list. The token is derived, not stored: `base64url(HMAC-SHA256(key = session token, "lf-csrf-v1"))`. The server recomputes it from the session cookie on each request, so it needs no column and no extra secret, and a page on another origin cannot compute it without the HttpOnly cookie.

## Consequences

One indexed lookup per request (cacheable later). Revocation is immediate. No JWT key management for user sessions.
