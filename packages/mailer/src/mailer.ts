import { AppError } from '@luaflow/contracts';

export type MailKind =
  | 'email_verification'
  | 'password_reset'
  | 'email_change'
  | 'account_change'
  | 'new_sign_in'
  | 'invitation'
  | 'contact'
  | 'waitlist'
  | 'billing';

export interface MailMessage {
  kind: MailKind;
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Outbound email port. Adapters must never log message bodies: they contain one-time links. */
export interface Mailer {
  readonly label: string;
  send(message: MailMessage): Promise<void>;
}

/** Keeps sent messages in memory. For tests. */
export class MemoryMailer implements Mailer {
  readonly label = 'memory';
  readonly sent: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }

  /** The most recent message to an address, optionally of one kind. */
  last(to: string, kind?: MailKind): MailMessage | undefined {
    return this.sent.findLast((m) => m.to === to && (kind === undefined || m.kind === kind));
  }
}

/** Used when no provider is configured: sending fails loudly instead of silently. */
export class UnconfiguredMailer implements Mailer {
  readonly label = 'unconfigured';

  send(): Promise<void> {
    return Promise.reject(
      new AppError('provider_unavailable', 'Email delivery is not configured on this server.'),
    );
  }
}
