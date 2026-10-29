import type { TransactionClient, User } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { signInFingerprint } from './sign-in-device.js';

/** What the "new sign-in" email may say. No IP address, no raw user agent. */
export interface NewSignInNotice {
  /** "Chrome on Windows". */
  device: string;
  at: Date;
}

/** Sends the "new sign-in to your account" email. */
export interface NewSignInNotifier {
  newSignIn(user: User, notice: NewSignInNotice): Promise<void>;
}

export interface NewDeviceAlertOptions {
  notifier: NewSignInNotifier;
  /** A fingerprint not seen for this long counts as new again. Defaults to 90 days. */
  rememberDays?: number;
  /** At most this many alerts per user per rolling 24 hours. Defaults to 3. */
  maxPerDay?: number;
  /** Delivery problems never fail the sign-in. */
  onDeliveryError?: (error: unknown) => void;
}

const DAY_MS = 86_400_000;

/**
 * Records where this sign-in came from and says whether to send an alert: only when the
 * device+network is new for the user (or unseen for `rememberDays`), the user has signed in
 * before (so never on the first sign-in after sign-up, nor the first after this shipped), and
 * fewer than `maxPerDay` alerts went out in the last 24 hours. Writes are upserts, so two
 * sign-ins at once cannot collide.
 */
export async function noteSignInDevice(
  tx: TransactionClient,
  input: {
    userId: string;
    request: { ipAddress?: string | null; userAgent?: string | null };
    now: Date;
    rememberDays: number;
    maxPerDay: number;
  },
): Promise<boolean> {
  const { userId, now } = input;
  const fingerprint = signInFingerprint(userId, input.request);
  const key = { userId_fingerprint: { userId, fingerprint } };
  const existing = await tx.signInDevice.findUnique({ where: key });
  const knownSince = new Date(now.getTime() - input.rememberDays * DAY_MS);
  let alert = false;
  if (!existing || existing.lastSeenAt < knownSince) {
    const signedInBefore = existing
      ? true
      : (await tx.signInDevice.count({ where: { userId }, take: 1 })) > 0;
    if (signedInBefore) {
      const recent = await tx.signInDevice.count({
        where: { userId, alertedAt: { gt: new Date(now.getTime() - DAY_MS) } },
      });
      alert = recent < input.maxPerDay;
    }
  }
  await tx.signInDevice.upsert({
    where: key,
    create: {
      id: uuidv7(),
      userId,
      fingerprint,
      firstSeenAt: now,
      lastSeenAt: now,
      alertedAt: alert ? now : null,
    },
    update: { lastSeenAt: now, ...(alert ? { alertedAt: now } : {}) },
  });
  return alert;
}
