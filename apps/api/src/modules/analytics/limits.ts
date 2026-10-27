import { z } from 'zod';
import { perIdentityKey } from '../../common/rate-limits.js';

/** Writes and estimates (which run a count over every player): per person, per minute. */
export const WRITE_LIMIT = { max: 30, timeWindow: '1 minute', keyGenerator: perIdentityKey };

export const ARCHIVED_QUERY = z.object({ archived: z.enum(['true', 'false']).optional() }).strict();
export type ArchivedQuery = z.infer<typeof ARCHIVED_QUERY>;
