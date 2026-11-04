import type { MailMessage } from './mailer.js';

const escape = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Plain, accessible HTML: one column, one button, the link repeated as text. */
function layout(heading: string, paragraphs: string[], action: { label: string; url: string }) {
  const body = paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;color:#33363b;font-size:15px;line-height:24px">${escape(p)}</p>`,
    )
    .join('');
  return `<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#f4f4f5;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px">
<tr><td>
<p style="margin:0 0 24px;font-weight:600;font-size:14px;color:#08090a">shipLua</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:28px;color:#08090a">${escape(heading)}</h1>
${body}
<p style="margin:24px 0"><a href="${escape(action.url)}" style="display:inline-block;background:#08090a;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:14px">${escape(action.label)}</a></p>
<p style="margin:0;color:#6c717a;font-size:12px;line-height:18px">Or paste this link into your browser:<br>${escape(action.url)}</p>
</td></tr></table></body></html>`;
}

function message(
  kind: MailMessage['kind'],
  to: string,
  subject: string,
  heading: string,
  paragraphs: string[],
  action: { label: string; url: string },
): MailMessage {
  return {
    kind,
    to,
    subject,
    text: `${heading}\n\n${paragraphs.join('\n\n')}\n\n${action.label}: ${action.url}\n`,
    html: layout(heading, paragraphs, action),
  };
}

const hours = (ms: number) => Math.round(ms / 3_600_000);

export function verificationEmail(input: {
  to: string;
  name: string;
  url: string;
  validForMs: number;
}) {
  return message(
    'email_verification',
    input.to,
    'Confirm your email for shipLua',
    `Confirm your email, ${input.name}`,
    [
      'Confirm this address so we can send you security notices and invitations.',
      `The link works once and expires in ${hours(input.validForMs)} hours. If you did not create a shipLua account, ignore this email.`,
    ],
    { label: 'Confirm email', url: input.url },
  );
}

export function passwordResetEmail(input: {
  to: string;
  name: string;
  url: string;
  validForMs: number;
}) {
  const minutes = Math.round(input.validForMs / 60_000);
  return message(
    'password_reset',
    input.to,
    'Reset your shipLua password',
    'Reset your password',
    [
      `Someone asked to reset the password for ${input.to}. If it was you, use the link below. It works once and expires in ${minutes} minutes.`,
      'Resetting signs you out of every device. If you did not ask for this, ignore this email; your password stays the same.',
    ],
    { label: 'Choose a new password', url: input.url },
  );
}

export function emailChangeEmail(input: {
  to: string;
  name: string;
  url: string;
  validForMs: number;
}) {
  const minutes = Math.round(input.validForMs / 60_000);
  return message(
    'email_change',
    input.to,
    'Confirm your new email for shipLua',
    `Confirm your new email, ${input.name}`,
    [
      `Someone asked to move a shipLua account to ${input.to}. If it was you, confirm below. The link works once and expires in ${minutes} minutes.`,
      'If you did not ask for this, ignore this email; nothing changes.',
    ],
    { label: 'Confirm new email', url: input.url },
  );
}

/** Sent to the old address after a password or email change, so a takeover is noticed. */
export function accountChangedEmail(input: {
  to: string;
  name: string;
  change: 'password' | 'email' | 'email_requested';
  newEmail?: string;
  url: string;
}) {
  const address = input.newEmail ?? 'a new address';
  const copy = {
    password: {
      subject: 'Your shipLua password was changed',
      what: 'The password for your shipLua account was changed. Other devices were signed out.',
    },
    email: {
      subject: 'Your shipLua email was changed',
      what: `The email for your shipLua account was changed to ${address}. Emails will go there from now on.`,
    },
    email_requested: {
      subject: 'Someone asked to change your shipLua email',
      what: `Someone signed in to your shipLua account asked to change its email to ${address}. It changes only if the link sent there is opened within an hour.`,
    },
  }[input.change];
  return message(
    'account_change',
    input.to,
    copy.subject,
    `Account change, ${input.name}`,
    [
      copy.what,
      input.change === 'email_requested'
        ? 'If this was not you, reset your password now. That cancels the change. Then email support@shiplua.com so we can secure the account.'
        : 'If this was not you, reset your password now and email support@shiplua.com so we can secure the account.',
    ],
    { label: 'Reset password', url: input.url },
  );
}

export function newSignInEmail(input: {
  to: string;
  name: string;
  when: Date;
  ipAddress: string | null;
  browser: string | null;
  url: string;
}) {
  return message(
    'new_sign_in',
    input.to,
    'New sign-in to your shipLua account',
    `New sign-in, ${input.name}`,
    [
      `Your account was signed in from a device or network we have not seen before, at ${input.when.toUTCString()}.`,
      `Network: ${input.ipAddress ?? 'unknown'}. Browser: ${input.browser ?? 'unknown'}.`,
      'If this was you, there is nothing to do. If not, sign out that session and change your password now.',
    ],
    { label: 'Review your sessions', url: input.url },
  );
}

export function invitationEmail(input: {
  to: string;
  orgName: string;
  inviterName: string;
  role: string;
  url: string;
  expiresAt: Date;
}) {
  const role = input.role.toLowerCase();
  return message(
    'invitation',
    input.to,
    `${input.inviterName} invited you to ${input.orgName} on shipLua`,
    `Join ${input.orgName} on shipLua`,
    [
      `${input.inviterName} invited you to join ${input.orgName} as ${/^[aeiou]/.test(role) ? 'an' : 'a'} ${role}.`,
      `Sign in or create an account with this email address to accept. The invitation expires on ${input.expiresAt.toUTCString()}.`,
    ],
    { label: 'Accept invitation', url: input.url },
  );
}

/** A contact-page message forwarded to the team inbox. Every field is visitor input. */
export function contactEmail(input: {
  to: string;
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
}): MailMessage {
  const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();
  const subject = `Contact: ${oneLine(input.subject)}`.slice(0, 200);
  const from = `${oneLine(input.name)} <${oneLine(input.email)}>`;
  const text = `From: ${from}\nSubject: ${oneLine(input.subject)}\nReference: ${input.id}\n\n${input.message}\n`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#18181b">
<p style="margin:0 0 4px;font-size:13px;color:#71717a">From</p><p style="margin:0 0 16px;font-size:15px">${escape(from)}</p>
<p style="margin:0 0 4px;font-size:13px;color:#71717a">Subject</p><p style="margin:0 0 16px;font-size:15px">${escape(oneLine(input.subject))}</p>
<p style="margin:0 0 16px;font-size:15px;line-height:24px;white-space:pre-wrap">${escape(input.message)}</p>
<p style="margin:0;font-size:12px;color:#71717a">Reference ${escape(input.id)}</p></body></html>`;
  return { kind: 'contact', to: input.to, subject, text, html };
}

/** A pricing-page waitlist signup forwarded to the team inbox. The email is visitor input. */
export function waitlistEmail(input: {
  to: string;
  id: string;
  email: string;
  plan: string;
}): MailMessage {
  const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();
  const email = oneLine(input.email);
  const plan = oneLine(input.plan);
  const text = `Email: ${email}\nPlan: ${plan}\nReference: ${input.id}\n`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#18181b">
<p style="margin:0 0 4px;font-size:13px;color:#71717a">Email</p><p style="margin:0 0 16px;font-size:15px">${escape(email)}</p>
<p style="margin:0 0 4px;font-size:13px;color:#71717a">Plan</p><p style="margin:0 0 16px;font-size:15px">${escape(plan)}</p>
<p style="margin:0;font-size:12px;color:#71717a">Reference ${escape(input.id)}</p></body></html>`;
  return {
    kind: 'waitlist',
    to: input.to,
    subject: `Waitlist: ${plan} · ${email}`.slice(0, 200),
    text,
    html,
  };
}

// ───────────── Billing notices (to studio owners) ─────────────

const day = (date: Date) =>
  date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

/**
 * The lasting copy of the "start now" request a buyer ticks at a plan or credits checkout
 * (EU/UK consumer law asks for confirmation on a durable medium). Keep in step with the
 * checkbox in apps/web/components/billing/start-now-consent.tsx and the refund policy.
 */
export function purchaseConfirmationEmail(input: {
  to: string;
  orgName: string;
  /** "the Pro plan" or "1,000 credits". */
  what: string;
  amountUsd: number;
  trial: boolean;
  purchasedAt: Date;
  consentVersion: string;
  url: string;
}) {
  const charged = input.trial
    ? 'Your free trial has started. Nothing was charged today; the plan price is charged when the trial ends unless you cancel first.'
    : `You paid $${input.amountUsd.toFixed(2)} on ${day(input.purchasedAt)}.`;
  return message(
    'billing',
    input.to,
    `Your shipLua purchase: ${input.what}`,
    `Thanks for buying ${input.what}`,
    [
      `${input.orgName} now has ${input.what}. ${charged}`,
      'At checkout you asked us to start straight away. If you are a consumer in the EU or UK, you can still withdraw within 14 days of the purchase. Because it started straight away, a refund then covers only the part you have not used: credits left from the purchase, or the days left in the plan period.',
      `To withdraw or ask about a refund, email billing@shiplua.com. Keep this email as your record of the request (reference ${input.consentVersion}).`,
    ],
    { label: 'Open billing', url: input.url },
  );
}

export function paymentFailedEmail(input: {
  to: string;
  orgName: string;
  graceEndsAt: Date;
  url: string;
}) {
  return message(
    'billing',
    input.to,
    `Payment failed for ${input.orgName} on shipLua`,
    'Your last payment did not go through',
    [
      `We could not charge the card for ${input.orgName}. Your plan stays on until ${day(input.graceEndsAt)} while you update it.`,
      'After that the studio moves to the Free plan. Nothing in the studio is deleted: tasks, releases, experiences and history all stay.',
    ],
    { label: 'Update payment details', url: input.url },
  );
}

export function trialEndingEmail(input: {
  to: string;
  orgName: string;
  planName: string;
  priceUsd: number;
  endsAt: Date;
  url: string;
}) {
  return message(
    'billing',
    input.to,
    `Your shipLua trial ends on ${day(input.endsAt)}`,
    `Your ${input.planName} trial ends soon`,
    [
      `The free trial for ${input.orgName} ends on ${day(input.endsAt)}. Your card will then be charged $${input.priceUsd} a month for ${input.planName}.`,
      'To avoid the charge, cancel before then from the billing page. Cancelling keeps your studio on the Free plan.',
    ],
    { label: 'Review billing', url: input.url },
  );
}

export function subscriptionEndedEmail(input: { to: string; orgName: string; url: string }) {
  return message(
    'billing',
    input.to,
    `${input.orgName} is now on the Free plan`,
    'Your subscription has ended',
    [
      `${input.orgName} is back on the Free plan with its monthly free credits. Purchased credits you still have keep working until they expire.`,
      'Nothing in the studio was deleted. You can choose a plan again at any time.',
    ],
    { label: 'Open billing', url: input.url },
  );
}

export function aiPausedEmail(input: { to: string; orgName: string; url: string }) {
  return message(
    'billing',
    input.to,
    `Hosted AI is on hold for ${input.orgName}`,
    'Hosted AI is on hold for your studio',
    [
      `A payment for ${input.orgName} was disputed, so new hosted AI jobs are paused while it is looked at. Everything else in the studio keeps working and nothing is deleted.`,
      'If you did not mean to dispute the payment, reply to this email and we will sort it out.',
    ],
    { label: 'Open billing', url: input.url },
  );
}

export function lowCreditsEmail(input: {
  to: string;
  orgName: string;
  remaining: number;
  resetsAt: Date;
  url: string;
}) {
  return message(
    'billing',
    input.to,
    `${input.orgName} is running low on AI credits`,
    'Your studio is running low on AI credits',
    [
      `${input.orgName} has ${input.remaining} AI credits left. Included credits reset on ${day(input.resetsAt)}.`,
      'Tasks, releases and connected AI tools keep working without credits; only hosted AI jobs need them.',
    ],
    { label: 'See usage', url: input.url },
  );
}

/** The shipLua team approved a waitlist request: an invite only this address can use. */
export function betaInviteEmail(input: { to: string; name: string; url: string; expiresAt: Date }) {
  return message(
    'invitation',
    input.to,
    'You’re invited to the shipLua beta',
    `You’re in, ${input.name}`,
    [
      'Thanks for asking to join shipLua. Your invite is ready.',
      `Create your account with this email address. The invite works once and expires on ${input.expiresAt.toUTCString()}.`,
    ],
    { label: 'Create your account', url: input.url },
  );
}
