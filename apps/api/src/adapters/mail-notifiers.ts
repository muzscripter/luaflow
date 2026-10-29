import type { AccountNotifier, NewSignInNotice, NewSignInNotifier } from '@luaflow/identity';
import {
  invitationEmail,
  newSignInEmail,
  passwordResetEmail,
  verificationEmail,
  type Mailer,
} from '@luaflow/mailer';
import type { InvitationNotice, InvitationNotifier } from '@luaflow/orgs';

/**
 * Links carry tokens in the URL fragment, which browsers never send to servers, proxies or in
 * Referer headers. The web pages read the fragment and post the token to the API.
 */
const link = (appUrl: string, path: string, token: string) =>
  `${appUrl}${path}#token=${encodeURIComponent(token)}`;

export class MailInvitationNotifier implements InvitationNotifier {
  constructor(
    private readonly mailer: Mailer,
    private readonly appUrl: string,
  ) {}

  send(notice: InvitationNotice): Promise<void> {
    return this.mailer.send(
      invitationEmail({
        to: notice.email,
        orgName: notice.orgName,
        inviterName: notice.inviterName,
        role: notice.role,
        url: link(this.appUrl, '/invite', notice.token),
        expiresAt: notice.expiresAt,
      }),
    );
  }
}

export class MailAccountNotifier implements AccountNotifier, NewSignInNotifier {
  constructor(
    private readonly mailer: Mailer,
    private readonly appUrl: string,
  ) {}

  emailVerification(
    user: { email: string; displayName: string },
    token: string,
    validForMs: number,
  ) {
    return this.mailer.send(
      verificationEmail({
        to: user.email,
        name: user.displayName,
        url: link(this.appUrl, '/verify-email', token),
        validForMs,
      }),
    );
  }

  passwordReset(user: { email: string; displayName: string }, token: string, validForMs: number) {
    return this.mailer.send(
      passwordResetEmail({
        to: user.email,
        name: user.displayName,
        url: link(this.appUrl, '/reset-password', token),
        validForMs,
      }),
    );
  }

  /** Points at "Forgot password": resetting signs every device out, without needing a studio. */
  newSignIn(user: { email: string; displayName: string }, notice: NewSignInNotice) {
    return this.mailer.send(
      newSignInEmail({
        to: user.email,
        name: user.displayName,
        device: notice.device,
        at: notice.at,
        url: `${this.appUrl}/forgot-password`,
      }),
    );
  }
}
