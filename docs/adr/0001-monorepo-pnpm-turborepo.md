# ADR-0001: TypeScript monorepo with pnpm workspaces and Turborepo

Status: Accepted (2026-10-26)

## Context

LuaFlow has a web app, an API, workers and later a desktop companion that must share contracts and domain rules.

## Decision

One repository, pnpm workspaces, Turborepo for task orchestration and caching. Apps in `apps/`, reusable domain and integration code in `packages/`. Each package exposes a single `src/index.ts`.

## Consequences

Shared zod contracts keep API and UI in sync. Boundary lint rules and cycle checks are required to stop the monorepo from becoming one big module.
