# ShipLua

Workflow and planning platform for Roblox studios: script audits, releases, LiveOps and supervised AI agents, built on read-only, scoped access.

The product was called LuaFlow during early development, so internal identifiers (packages `@luaflow/*`, database roles, Render service names) keep that name; renaming them would break deployments and stored data.

- Design: [docs/README.md](docs/README.md)
- Conventions, security rules and verified limits: [CLAUDE.md](CLAUDE.md)

## Quick start

Requirements: Node 22, pnpm 10, Docker (or local PostgreSQL 16 and Redis 7).

```bash
docker compose up -d
cp .env.example .env              # then set LOCAL_DEV_KMS_KEY=$(openssl rand -base64 32)
pnpm install
pnpm db:generate
DATABASE_URL=postgresql://luaflow:luaflow@localhost:5432/luaflow_dev pnpm db:deploy
pnpm --filter @luaflow/api dev   # http://localhost:4000/v1/health/live
pnpm --filter @luaflow/web dev   # http://localhost:3000
pnpm --filter @luaflow/worker dev  # background jobs
```

Without Roblox OAuth credentials the API uses a mock Roblox adapter; everything it returns is labelled as demo data. Without `ANTHROPIC_API_KEY` the assistant and AI review use labelled demo stand-ins outside production.

## Studio plugin

Settings → Studio plugin shows a one-line install command (PowerShell on Windows, shell on macOS) that downloads `ShipLua.rbxmx` into Studio's plugins folder. In Studio, open ShipLua, press Sign in, and approve the code on the web. The plugin reads the open place, never changes it, and never handles Roblox cookies or passwords.

## Checks

```bash
pnpm format:check && pnpm typecheck && pnpm lint && pnpm test
DATABASE_URL=postgresql://luaflow:luaflow@localhost:5432/luaflow_test pnpm db:deploy
DATABASE_URL=postgresql://luaflow:luaflow@localhost:5432/luaflow_test pnpm test:int
```
