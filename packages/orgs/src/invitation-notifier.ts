export interface InvitationNotice {
  orgName: string;
  inviterName: string;
  email: string;
  role: string;
  /** Plaintext invitation token. Only ever handed to the notifier, never stored or returned. */
  token: string;
  expiresAt: Date;
}

/** Delivers invitation links. The API implements this with the mailer. */
export interface InvitationNotifier {
  send(notice: InvitationNotice): Promise<void>;
}
