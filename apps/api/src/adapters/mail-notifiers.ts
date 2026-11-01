import type {
  AccountChangeNotifier,
  AccountNotifier,
  LoginAlertNotifier,
  NewSignIn,
} from '@luaflow/identity';
import {
  accountChangedEmail,
  emailChangeEmail,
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

export class MailAccountNotifier implements AccountNotifier {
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
}

export class MailLoginAlertNotifier implements LoginAlertNotifier {
  constructor(
    private readonly mailer: Mailer,
    private readonly appUrl: string,
  ) {}

  newDevice(user: { email: string; displayName: string }, signIn: NewSignIn) {
    return this.mailer.send(
      newSignInEmail({
        to: user.email,
        name: user.displayName,
        when: signIn.at,
        ipAddress: signIn.ipAddress,
        browser: signIn.userAgent,
        url: `${this.appUrl}/app`,
      }),
    );
  }
}

export class MailAccountChangeNotifier implements AccountChangeNotifier {
  constructor(
    private readonly mailer: Mailer,
    private readonly appUrl: string,
  ) {}

  emailChangeLink(to: string, user: { displayName: string }, token: string, validForMs: number) {
    return this.mailer.send(
      emailChangeEmail({
        to,
        name: user.displayName,
        url: link(this.appUrl, '/confirm-email-change', token),
        validForMs,
      }),
    );
  }

  accountChanged(
    to: string,
    user: { displayName: string },
    change:
      | { kind: 'password' }
      | { kind: 'email'; newEmail: string }
      | { kind: 'email_requested'; newEmail: string },
  ) {
    return this.mailer.send(
      accountChangedEmail({
        to,
        name: user.displayName,
        change: change.kind,
        ...(change.kind === 'password' ? {} : { newEmail: change.newEmail }),
        url: `${this.appUrl}/forgot-password`,
      }),
    );
  }
}
