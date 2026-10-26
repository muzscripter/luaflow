import nodemailer from 'nodemailer';
import type { Mailer, MailMessage } from './mailer.js';

/** Delivers through any SMTP provider. Credentials come from the SMTP URL in configuration. */
export class SmtpMailer implements Mailer {
  readonly label = 'smtp';
  private readonly transport: ReturnType<typeof nodemailer.createTransport>;

  constructor(
    smtpUrl: string,
    private readonly from: string,
  ) {
    this.transport = nodemailer.createTransport(smtpUrl);
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      headers: { 'X-LuaFlow-Kind': message.kind },
    });
  }
}
