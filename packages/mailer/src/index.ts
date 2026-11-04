export {
  MemoryMailer,
  UnconfiguredMailer,
  type Mailer,
  type MailKind,
  type MailMessage,
} from './mailer.js';
export { DevOutboxMailer } from './dev-mailer.js';
export { SmtpMailer } from './smtp-mailer.js';
export {
  aiPausedEmail,
  betaInviteEmail,
  contactEmail,
  waitlistEmail,
  lowCreditsEmail,
  paymentFailedEmail,
  purchaseConfirmationEmail,
  subscriptionEndedEmail,
  trialEndingEmail,
  invitationEmail,
  newSignInEmail,
  passwordResetEmail,
  emailChangeEmail,
  accountChangedEmail,
  verificationEmail,
} from './templates.js';
