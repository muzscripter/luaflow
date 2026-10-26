import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Mailer, MailMessage } from './mailer.js';

/**
 * DEVELOPMENT ONLY. Nothing is delivered. Each message is written to a local outbox folder
 * (git-ignored) so links can be opened by hand, and a one-line notice names the file.
 * Refuses to start in production.
 */
export class DevOutboxMailer implements Mailer {
  readonly label = 'dev-outbox (not delivered)';

  constructor(
    private readonly directory: string,
    private readonly notice: (line: string) => void,
    nodeEnv: string,
  ) {
    if (nodeEnv === 'production') {
      throw new Error('DevOutboxMailer must not be used in production.');
    }
  }

  async send(message: MailMessage): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = join(this.directory, `${stamp}-${message.kind}.txt`);
    await writeFile(file, `To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    this.notice(`[DEV MAILER - not delivered] ${message.kind} for ${message.to} saved to ${file}`);
  }
}
