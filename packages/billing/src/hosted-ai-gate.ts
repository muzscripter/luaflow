import type { TransactionClient } from '@luaflow/db';
import type { CliAccess } from './ai-access.js';
import type { AiMeter, CreditsService, ReserveInput } from './credits.js';

/** A meter that charges nothing but still checks the plan, for servers with AI_METERING off. */
export interface HostedAiGate extends AiMeter {
  hostedAi(tx: TransactionClient, orgId: string): Promise<CliAccess>;
  assertHostedAi(tx: TransactionClient, orgId: string): Promise<void>;
}

/**
 * With metering off no credits are held or charged, but a plan without shipLua-hosted AI
 * (Individual) is still refused: that is an entitlement, not a charge. Staff studios and beta
 * testers pass, as with metering on.
 */
export function hostedAiGate(credits: CreditsService): HostedAiGate {
  return {
    hostedAi: (tx, orgId) => credits.hostedAi(tx, orgId),
    assertHostedAi: (tx, orgId) => credits.assertHostedAi(tx, orgId),
    reserve: (tx: TransactionClient, orgId: string, _input: ReserveInput) =>
      credits.assertHostedAi(tx, orgId),
    settle: () => Promise.resolve({ credits: 0 }),
    release: () => Promise.resolve(),
  };
}
