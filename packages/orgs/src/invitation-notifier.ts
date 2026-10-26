import { AppError } from '@luaflow/contracts';

export interface InvitationNotice {
  orgName: string;
  inviterName: string;
  email: string;
  role: string;
  /** Plaintext invitation token. Only ever handed to the notifier, never stored or returned. */
  token: string;
  expiresAt: Date;
}

/** Delivers invitation links. Production: email adapter (Phase 2). */
export interface InvitationNotifier {
  send(notice: InvitationNotice): Promise<void>;
}

/**
 * DEVELOPMENT ONLY. Writes the invitation link to the provided sink (the dev console).
 * Clearly labeled so nobody mistakes it for real delivery.
 */
export class DevLogInvitationNotifier implements InvitationNotifier {
  constructor(
    private readonly acceptUrlBase: string,
    private readonly sink: (line: string) => void,
    nodeEnv: string,
  ) {
    if (nodeEnv === 'production') {
      throw new Error('DevLogInvitationNotifier must not be used in production.');
    }
  }

  send(notice: InvitationNotice): Promise<void> {
    const url = `${this.acceptUrlBase}?token=${encodeURIComponent(notice.token)}`;
    this.sink(
      `[DEV MAILER - not delivered] Invitation for ${notice.email} (${notice.role}) to ${notice.orgName}: ${url}`,
    );
    return Promise.resolve();
  }
}

/** Used when no mail provider is configured: invitations fail loudly instead of silently. */
export class UnconfiguredInvitationNotifier implements InvitationNotifier {
  send(): Promise<void> {
    return Promise.reject(
      new AppError(
        'provider_unavailable',
        'Email delivery is not configured, so invitations cannot be sent yet.',
      ),
    );
  }
}
