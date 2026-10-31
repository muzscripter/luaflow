import type { Capability, CapabilityState, ConnectionMethod } from '@luaflow/db';
import type { GrantedScope } from './roblox-port.js';

/** Scopes shipLua's OAuth app requests (registered with Roblox; read-only). */
export const OAUTH_SCOPES = [
  'openid',
  'profile',
  'developer-product:read',
  'game-pass:read',
  'universe.analytics:read',
] as const;

interface CapabilityRule {
  capability: Capability;
  label: string;
  /** Scope the capability needs; null when no scope is listed (universe info). */
  scope: string | null;
  /** Methods with no supported Roblox API for this capability. */
  unsupported?: readonly ConnectionMethod[];
}

export const CAPABILITY_RULES: readonly CapabilityRule[] = [
  { capability: 'UNIVERSE_READ', label: 'Experience details', scope: null },
  {
    capability: 'DEVELOPER_PRODUCT_READ',
    label: 'Developer products',
    scope: 'developer-product:read',
  },
  { capability: 'GAME_PASS_READ', label: 'Game passes', scope: 'game-pass:read' },
  { capability: 'ANALYTICS_READ', label: 'Analytics', scope: 'universe.analytics:read' },
  {
    capability: 'INSTANCE_READ',
    label: 'Place instances',
    scope: 'universe.place.instance:read',
    // Roblox documents the instance API for API keys only.
    unsupported: ['ROBLOX_OAUTH'],
  },
];

export interface CapabilityResult {
  capability: Capability;
  state: CapabilityState;
  detail: string | null;
}

export interface DiscoveryInput {
  method: ConnectionMethod;
  universeId: string;
  scopes: readonly GrantedScope[];
  /** OAuth only: universes the grant covers. */
  grantedUniverses: readonly string[] | 'all' | null;
  /** Result of reading the universe with this connection. */
  universe: { ok: true; displayName: string } | { ok: false; detail: string };
  /** Who owns the experience on Roblox, when known. Group games need group permission. */
  ownerKind?: 'user' | 'group' | null;
}

/** Shown when a group-owned game is not selected or lacks a scope. */
export const GROUP_GAME_HINT =
  'This is a group game: authorize with an account that has group permission and select it on Roblox’s screen.';

/**
 * Open Cloud has spelled the analytics read scope both ways: `universe.analytics:read` on OAuth
 * (the form shipLua requests) and `universe-analytics:read` on some API keys. Either grant covers
 * analytics.
 */
const ANALYTICS_READ_SCOPES = new Set(['universe.analytics:read', 'universe-analytics:read']);

export function canonicalScope(scope: string): string {
  return scope === 'universe-analytics:read' ? 'universe.analytics:read' : scope;
}

function scopeMatches(granted: string, needed: string) {
  if (granted === needed) return true;
  return ANALYTICS_READ_SCOPES.has(granted) && ANALYTICS_READ_SCOPES.has(needed);
}

function scopeCovers(scopes: readonly GrantedScope[], scope: string, universeId: string) {
  return scopes.some(
    (granted) =>
      scopeMatches(granted.scope, scope) &&
      (granted.universeId === null || granted.universeId === universeId),
  );
}

/** Pure: decides each capability's state for one experience and one connection. */
export function evaluateCapabilities(input: DiscoveryInput): CapabilityResult[] {
  const coversUniverse =
    input.method !== 'ROBLOX_OAUTH' ||
    input.grantedUniverses === 'all' ||
    (input.grantedUniverses ?? []).includes(input.universeId);

  return CAPABILITY_RULES.map((rule): CapabilityResult => {
    if (rule.unsupported?.includes(input.method)) {
      return {
        capability: rule.capability,
        state: 'UNSUPPORTED',
        detail: 'Roblox only offers this through API keys.',
      };
    }
    if (!coversUniverse) {
      return {
        capability: rule.capability,
        state: 'MISSING_SCOPE',
        detail: withGroupHint(
          input,
          'This experience was not selected when the connection was authorized.',
        ),
      };
    }
    if (rule.scope === null) {
      return input.universe.ok
        ? { capability: rule.capability, state: 'AVAILABLE', detail: input.universe.displayName }
        : { capability: rule.capability, state: 'ERROR', detail: input.universe.detail };
    }
    if (!scopeCovers(input.scopes, rule.scope, input.universeId)) {
      return {
        capability: rule.capability,
        state: 'MISSING_SCOPE',
        detail: withGroupHint(input, `Needs the ${rule.scope} scope for this experience.`),
      };
    }
    return { capability: rule.capability, state: 'AVAILABLE', detail: null };
  });
}

function withGroupHint(input: DiscoveryInput, detail: string): string {
  return input.ownerKind === 'group' ? `${detail} ${GROUP_GAME_HINT}` : detail;
}

/** Splits an OAuth `scope` string into grants (OAuth grants are not universe-limited here). */
export function parseScopeString(scope: string): GrantedScope[] {
  return [
    ...new Set(
      scope
        .split(/\s+/)
        .filter((s) => /^[a-z][a-z0-9.:-]{0,95}$/.test(s))
        .map(canonicalScope),
    ),
  ].map((value) => ({ scope: value, universeId: null }));
}
