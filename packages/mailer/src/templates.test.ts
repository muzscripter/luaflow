import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DevOutboxMailer } from './dev-mailer.js';
import { invitationEmail, passwordResetEmail, verificationEmail } from './templates.js';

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
});
