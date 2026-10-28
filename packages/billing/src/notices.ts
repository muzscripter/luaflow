import type { TransactionClient } from '@luaflow/db';

/** A short note for a person's inbox. The body is plain text. */
export interface PersonNotice {
  kind: 'GIFT' | 'ADMIN';
  title: string;
  body: string;
  fromName?: string;
}

/**
 * Writes the note in the same transaction as the change it describes. `orgId` addresses the
 * studio's owners and admins; `userIds` addresses those people.
 */
export type NoticePoster = (
  tx: TransactionClient,
  target: { orgId: string } | { userIds: readonly string[] },
  notice: PersonNotice,
) => Promise<void>;
