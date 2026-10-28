import type { AppConfig } from '@luaflow/config';
import type { PublicSecurityControls, SecurityControlState } from '@luaflow/contracts';

/** Whether the API process has a key service to encrypt MFA secrets and Roblox tokens. */
export function keyServiceConfigured(config: AppConfig): boolean {
  return config.kms.secretKeys.length > 0 || Boolean(config.kms.localDevKey);
}

/**
 * Public /security badges from config alone. Never returns secrets — only live /
 * pending_approval / unavailable for controls that depend on the key service and
 * Roblox OAuth review.
 */
export function publicSecurityControls(config: AppConfig): PublicSecurityControls {
  const keys = keyServiceConfigured(config);
  const twoFactor: SecurityControlState = keys ? 'live' : 'unavailable';
  let robloxAccess: SecurityControlState;
  if (!keys) {
    robloxAccess = 'unavailable';
  } else if (!config.roblox.oauthReviewed) {
    robloxAccess = 'pending_approval';
  } else {
    robloxAccess = 'live';
  }
  return {
    twoFactor,
    robloxAccess,
    keyService: keys ? 'configured' : 'missing',
  };
}
