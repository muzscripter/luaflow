import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, WEB_ORIGIN, type TestApp } from './helpers.js';

describe('public website endpoints', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp({ SHOWCASE_SOURCE: 'demo', CONTACT_INBOX: 'team@example.com' });
  });
  afterAll(async () => {
    await t.close();
  });

  it('serves the showcase, flagged as demo data in development', async () => {
    const response = await t.http.inject({ method: 'GET', url: '/v1/public/showcase' });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ isDemo: boolean; games: unknown[]; studios: string[] }>();
    expect(body.isDemo).toBe(true);
    expect(body.games.length).toBeGreaterThan(0);
    expect(response.headers['cache-control']).toContain('max-age=60');
  });

  it('stores a contact message write-only and forwards it to the inbox', async () => {
    const subject = `Partnership ${Date.now()}`;
    const response = await t.http.inject({
      method: 'POST',
      url: '/v1/public/contact',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: {
        name: 'Alex',
        email: 'alex@example.com',
        subject,
        message: 'We would like to talk about our game.',
      },
    });
    expect(response.statusCode).toBe(202);
    const mail = t.mailer.last('team@example.com', 'contact');
    expect(mail?.subject).toBe(`Contact: ${subject}`);
    expect(mail?.text).toContain('alex@example.com');
    // The application role can add messages but never read them back.
    await expect(t.db.$queryRaw`SELECT count(*) FROM contact_messages`).rejects.toThrow();
  });

  it('accepts but drops honeypot submissions, and validates input', async () => {
    const before = t.mailer.sent.length;
    const bot = await t.http.inject({
      method: 'POST',
      url: '/v1/public/contact',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: {
        name: 'Bot',
        email: 'bot@example.com',
        subject: 'Hi',
        message: 'Buy followers today please',
        website: 'https://spam.example',
      },
    });
    expect(bot.statusCode).toBe(202);
    expect(t.mailer.sent.length).toBe(before);
    const bad = await t.http.inject({
      method: 'POST',
      url: '/v1/public/contact',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: { name: '', email: 'nope', subject: 'x', message: 'short', extra: true },
    });
    expect(bad.statusCode).toBe(400);
    const joined = await t.http.inject({
      method: 'POST',
      url: '/v1/public/waitlist',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: { email: 'Studio@Example.com', plan: 'CREATOR' },
    });
    expect(joined.statusCode).toBe(202);
    const waitlist = t.mailer.last('team@example.com', 'waitlist');
    expect(waitlist?.text).toContain('studio@example.com');
    expect(waitlist?.text).toContain('CREATOR');
    await expect(t.db.$queryRaw`SELECT count(*) FROM pricing_waitlist`).rejects.toThrow();
    const botWaitlist = await t.http.inject({
      method: 'POST',
      url: '/v1/public/waitlist',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: { email: 'bot@example.com', plan: 'STUDIO', website: 'https://spam.example' },
    });
    expect(botWaitlist.statusCode).toBe(202);
    expect(t.mailer.sent.filter((message) => message.kind === 'waitlist')).toHaveLength(1);
    const noOrigin = await t.http.inject({
      method: 'POST',
      url: '/v1/public/contact',
      headers: { 'content-type': 'application/json' },
      payload: { name: 'A', email: 'a@example.com', subject: 'x', message: 'long enough text' },
    });
    expect(noOrigin.statusCode).toBe(403);
  });
});
