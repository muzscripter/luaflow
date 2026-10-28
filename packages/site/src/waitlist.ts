import type { WaitlistRequest } from '@luaflow/contracts';
import type { DatabaseClient } from '@luaflow/db';
import type { Mailer } from '@luaflow/mailer';
import { waitlistEmail } from '@luaflow/mailer';
import { hashToken, uuidv7 } from '@luaflow/security';
import type { ContactLogger } from './contact.js';

/**
 * Stores pricing-page waitlist signups and forwards each one to the team inbox when email is
 * configured. The stored row is what counts: a failed email never loses a signup.
 */
export class WaitlistService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly options: {
      mailer: Mailer | null;
      inbox: string | null;
      logger: ContactLogger;
    },
  ) {}

  /** Returns false when the signup was dropped as spam (the caller still answers success). */
  async submit(input: WaitlistRequest, ip: string): Promise<boolean> {
    if (input.website && input.website.trim() !== '') {
      return false;
    }
    const id = uuidv7();
    const email = input.email.trim().toLowerCase();
    // Plain INSERT without RETURNING: the application role may insert but not read this table.
    await this.db.$executeRaw`
      INSERT INTO pricing_waitlist (id, email, plan, ip_hash)
      VALUES (${id}::uuid, ${email}, ${input.plan}, ${Buffer.from(hashToken(ip)).toString('hex')})`;
    const { mailer, inbox, logger } = this.options;
    if (mailer && inbox) {
      try {
        await mailer.send(waitlistEmail({ to: inbox, id, email, plan: input.plan }));
      } catch (error) {
        logger.warn({ err: error, waitlistId: id }, 'waitlist email not sent');
      }
    }
    return true;
  }
}
