import type { AppConfig } from '@luaflow/config';
import type { IntegrationStatusDto, ServiceStatusDto } from '@luaflow/contracts';

/**
 * Which server-side services are set up, from configuration alone. Reports states and
 * non-secret details only: never a key, a token, an SMTP URL or any part of one.
 */
export function serviceStatus(config: AppConfig, kmsAvailable: boolean): IntegrationStatusDto {
  const roblox = config.roblox.adapter;
  const stripe = config.billing.stripe;
  const services: ServiceStatusDto[] = [
    {
      id: 'roblox_oauth',
      state: roblox === 'http' ? 'configured' : roblox === 'mock' ? 'demo' : 'off',
      detail:
        roblox === 'http' && !config.roblox.oauthReviewed
          ? 'Pending Roblox approval (10-user private beta until review)'
          : null,
    },
    { id: 'roblox_sign_in', state: config.signIn.roblox ? 'configured' : 'off', detail: null },
    { id: 'key_service', state: kmsAvailable ? 'configured' : 'missing', detail: null },
    {
      id: 'email',
      state: config.mail.smtpUrl ? 'configured' : config.isProduction ? 'missing' : 'demo',
      detail: null,
    },
    {
      id: 'ai',
      state:
        config.assistant.provider === 'anthropic'
          ? 'configured'
          : config.assistant.provider === 'mock'
            ? 'demo'
            : 'off',
      detail: config.assistant.provider === 'anthropic' ? config.assistant.model : null,
    },
    { id: 'ai_metering', state: config.billing.metering ? 'configured' : 'off', detail: null },
    {
      id: 'payments',
      state: stripe ? 'configured' : 'off',
      detail: stripe ? `${stripe.mode} mode` : null,
    },
    {
      id: 'payments_webhook',
      state: !stripe ? 'off' : stripe.webhookSecret ? 'configured' : 'missing',
      detail: null,
    },
    {
      id: 'market',
      state:
        config.site.marketSource === 'roblox'
          ? 'configured'
          : config.site.marketSource === 'demo'
            ? 'demo'
            : 'off',
      detail: null,
    },
  ];
  return { services };
}
