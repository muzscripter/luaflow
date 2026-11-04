import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DevOutboxMailer } from './dev-mailer.js';
import {
  aiPausedEmail,
  invitationEmail,
  newSignInEmail,
  passwordResetEmail,
  paymentFailedEmail,
  purchaseConfirmationEmail,
  trialEndingEmail,
  verificationEmail,
} from './templates.js';

describe('email templates', () => {
  it('escapes user-controlled text in HTML', () => {
    const mail = invitationEmail({
      to: 'a@example.com',
      orgName: '<script>alert(1)</script>',
      inviterName: 'Eve "the" <b>',
      role: 'ADMIN',
      url: 'https://app.example.com/invite#token=abc',
      expiresAt: new Date('2026-11-01T00:00:00Z'),
    });
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.text).toContain('as an admin');
    expect(mail.subject).toContain('invited you to');
  });

  it('includes the one-time link and its lifetime', () => {
    const verify = verificationEmail({
      to: 'a@example.com',
      name: 'Ana',
      url: 'https://x/v#token=t',
      validForMs: 86_400_000,
    });
    expect(verify.text).toContain('https://x/v#token=t');
    expect(verify.text).toContain('24 hours');
    const reset = passwordResetEmail({
      to: 'a@example.com',
      name: 'Ana',
      url: 'https://x/r#token=t',
      validForMs: 3_600_000,
    });
    expect(reset.text).toContain('60 minutes');
    expect(reset.kind).toBe('password_reset');
    const alert = newSignInEmail({
      to: 'a@example.com',
      name: 'Ana',
      when: new Date('2026-10-29T12:00:00Z'),
      ipAddress: '203.0.113.9',
      browser: '<b>Firefox</b>',
      url: 'https://x/app/settings',
    });
    expect(alert.kind).toBe('new_sign_in');
    expect(alert.text).toContain('203.0.113.9');
    expect(alert.html).not.toContain('<b>Firefox');
  });
});

describe('DevOutboxMailer', () => {
  it('refuses production', () => {
    expect(() => new DevOutboxMailer('/tmp/x', () => undefined, 'production')).toThrow();
  });

  it('writes to the outbox and announces only the recipient and file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lf-mail-'));
    const lines: string[] = [];
    const mailer = new DevOutboxMailer(dir, (line) => lines.push(line), 'development');
    await mailer.send(
      verificationEmail({
        to: 'a@example.com',
        name: 'Ana',
        url: 'https://x/v#token=secret-token',
        validForMs: 1,
      }),
    );
    const [file] = await readdir(dir);
    expect(await readFile(join(dir, file ?? ''), 'utf8')).toContain('secret-token');
    expect(lines.join('\n')).not.toContain('secret-token');
    expect(lines[0]).toContain('not delivered');
  });

  it('writes billing notices that never threaten data and escape studio names', () => {
    const failed = paymentFailedEmail({
      to: 'o@example.com',
      orgName: '<b>Studio</b>',
      graceEndsAt: new Date('2026-11-03T00:00:00Z'),
      url: 'https://app.example.com/app/s/billing',
    });
    expect(failed.kind).toBe('billing');
    expect(failed.html).not.toContain('<b>Studio');
    expect(failed.text).toContain('November 3, 2026');
    expect(failed.text).toContain('Nothing in the studio is deleted');
    const trial = trialEndingEmail({
      to: 'o@example.com',
      orgName: 'Studio',
      planName: 'Creator',
      priceUsd: 15,
      endsAt: new Date('2026-11-03T00:00:00Z'),
      url: 'https://app.example.com/app/s/billing',
    });
    expect(trial.text).toContain('$15 a month');
    expect(trial.text).toContain('cancel before then');
    expect(aiPausedEmail({ to: 'o@example.com', orgName: 'S', url: 'https://x' }).text).toContain(
      'nothing is deleted',
    );
  });
});

describe('purchase confirmation email', () => {
  const base = {
    to: 'buyer@example.com',
    orgName: 'Moon <Studio>',
    what: 'the Pro plan',
    purchasedAt: new Date('2026-11-01T12:00:00Z'),
    consentVersion: 'start-now-2026-11-01',
    url: 'https://app.example.com/app/moon/billing',
  };

  it('repeats the start-now request and the partial EU/UK refund', () => {
    const mail = purchaseConfirmationEmail({ ...base, amountUsd: 19, trial: false });
    expect(mail.subject).toBe('Your shipLua purchase: the Pro plan');
    expect(mail.text).toContain('You paid $19.00 on');
    expect(mail.text).toContain('asked us to start straight away');
    expect(mail.text).toContain('within 14 days');
    expect(mail.text).toContain('start-now-2026-11-01');
    expect(mail.html).toContain('Moon &lt;Studio&gt;');
  });

  it('says nothing was charged when a trial starts', () => {
    const mail = purchaseConfirmationEmail({ ...base, amountUsd: 0, trial: true });
    expect(mail.text).toContain('Nothing was charged today');
    expect(mail.text).not.toContain('You paid');
  });
});
