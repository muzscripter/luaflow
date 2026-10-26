import type { DatabaseClient } from '@luaflow/db';
import type { JobHandlers, Jobs } from '@luaflow/jobs';
import type { Logger } from '@luaflow/observability';

export interface HandlerDependencies {
  db: DatabaseClient;
  logger: Logger;
}

/** Maps every job type in the catalog to its processor. */
export function handlers(_deps: HandlerDependencies): JobHandlers<Jobs> {
  return {};
}
