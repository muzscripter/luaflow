import type { ContactRequest } from '@luaflow/contracts';
import type { DatabaseClient } from '@luaflow/db';
import type { Mailer } from '@luaflow/mailer';
import { contactEmail } from '@luaflow/mailer';
import { hashToken, uuidv7 } from '@luaflow/security';

export interface ContactLogger {
  warn(details: object, message: string): void;
}

/**
 * Stores contact-page messages and forwards each one to the team inbox when email is configured.
 * The stored copy is what counts: a failed email never loses a message.
 */
export class ContactService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly options: {
      mailer: Mailer | null;
      inbox: string | null;
      logger: ContactLogger;
    },
  ) {}

  /** Returns false when the message was dropped as spam (the caller still answers success). */
  async submit(input: ContactRequest, ip: string): Promise<boolean> {
    if (input.website && input.website.trim() !== '') {
      return false;
    }
    const id = uuidv7();
    // Plain INSERT without RETURNING: the application role may insert but not read this table.
    await this.db.$executeRaw`
      INSERT INTO contact_messages (id, name, email, subject, message, ip_hash)
      VALUES (${id}::uuid, ${input.name}, ${input.email}, ${input.subject}, ${input.message}, ${Buffer.from(hashToken(ip)).toString('hex')})`;
    const { mailer, inbox, logger } = this.options;
    if (mailer && inbox) {
      try {
        await mailer.send(contactEmail({ to: inbox, id, ...input }));
      } catch (error) {
        logger.warn({ err: error, contactId: id }, 'contact email not sent');
      }
    }
    return true;
  }
}
