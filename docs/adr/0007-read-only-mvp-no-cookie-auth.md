# ADR-0007: Read-only MVP; no Roblox cookie authentication, ever

Status: Accepted (2026-10-26)

## Decision

The MVP requests only read scopes (`openid`, `profile`, `developer-product:read`, `game-pass:read`, `universe.analytics:read`). LuaFlow never asks for or stores `.ROBLOSECURITY` cookies or passwords; endpoints that only support cookie auth are treated as unsupported. Features depending on them (listing a user's experiences, competitor catalogs, sales report download) are not built.

## Consequences

Users enter universe ids manually or pick from OAuth-granted resources. Some competitor features are impossible and are labeled as such in the product.
