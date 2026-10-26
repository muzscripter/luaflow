import type { ConnectionsService } from '@luaflow/connections';
import { AppError } from '@luaflow/contracts';
import { PermanentJobError, type JobHandlers, type Jobs } from '@luaflow/jobs';

export interface HandlerDependencies {
  connections: ConnectionsService;
}

/** Errors that another attempt cannot fix. Everything else is retried with backoff. */
function permanent(error: unknown): never {
  if (
    error instanceof AppError &&
    ['not_found', 'conflict', 'validation_failed', 'forbidden', 'provider_unavailable'].includes(
      error.code,
    )
  ) {
    throw new PermanentJobError(error.code, error.message);
  }
  throw error;
}

/** Maps every job type in the catalog to its processor. */
export function handlers(deps: HandlerDependencies): JobHandlers<Jobs> {
  return {
    'connections.discover': async ({ orgId, payload }) => {
      await deps.connections.discover(orgId, payload.connectionId).catch(permanent);
    },
  };
}
