import { MockRobloxAdapter } from './roblox-mock.js';
import { RobloxHttpAdapter } from './roblox-http.js';
import type { RobloxPort } from './roblox-port.js';

export interface RobloxSettings {
  adapter: 'http' | 'mock' | 'off';
  clientId: string | undefined;
  clientSecret: string | undefined;
  redirectUri: string;
  allowedRedirectUris?: readonly string[];
  apiBaseUrl: string;
}

/** Builds the configured Roblox adapter, or null when connections are switched off. */
export function createRobloxPort(settings: RobloxSettings, nodeEnv: string): RobloxPort | null {
  if (settings.adapter === 'mock') {
    return new MockRobloxAdapter(settings.redirectUri, nodeEnv);
  }
  if (settings.adapter === 'http' && settings.clientId && settings.clientSecret) {
    return new RobloxHttpAdapter({
      clientId: settings.clientId,
      clientSecret: settings.clientSecret,
      redirectUri: settings.redirectUri,
      ...(settings.allowedRedirectUris
        ? { allowedRedirectUris: settings.allowedRedirectUris }
        : {}),
      baseUrl: settings.apiBaseUrl,
    });
  }
  return null;
}
