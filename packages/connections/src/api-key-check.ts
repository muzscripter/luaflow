import type { CheckApiKeyResponse } from '@luaflow/contracts';
import { CAPABILITY_RULES, canonicalScope } from './capabilities.js';
import type { ApiKeyInfo } from './roblox-port.js';

const IDENTITY_SCOPES = new Set(['openid', 'profile']);

/** What a pasted key can read, what it lacks, and any write access it should not have. */
export function summarizeApiKey(info: ApiKeyInfo): CheckApiKeyResponse {
  const granted = new Set(info.scopes.map((s) => canonicalScope(s.scope)));
  const wanted = CAPABILITY_RULES.flatMap((rule) => (rule.scope ? [rule.scope] : []));
  return {
    name: info.name,
    expiresAt: info.expiresAt?.toISOString() ?? null,
    universeIds: [
      ...new Set(info.scopes.flatMap((s) => (s.universeId ? [s.universeId] : []))),
    ].sort(),
    missingScopes: wanted.filter((scope) => !granted.has(scope)),
    writeScopes: [...granted]
      .filter((scope) => !scope.endsWith(':read') && !IDENTITY_SCOPES.has(scope))
      .sort(),
  };
}
