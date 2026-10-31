import { randomBytes } from 'node:crypto';
import { AppError } from '@luaflow/contracts';
import type { DatabaseClient, TransactionClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { hashBetaCode } from './billing.service.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I

/** Platform flag: when on, new accounts need a valid, unused invite code. */
export const INVITE_ONLY_FLAG = 'invite_only';

export const REFERRAL_RULES = {
  /** Credits the person who shared the code gets, once the new studio's payment has held. */
  referrerCredits: 500,
  /** Credits the new studio gets at the same moment. */
  referredCredits: 300,
  /** Days a qualifying payment must stand (no refund, no dispute) before anyone is rewarded. */
  holdDays: 14,
  /** Rewards one person can earn; later referrals still reward the new studio. */
  maxRewardsPerReferrer: 10,
  /** Sign-ups one code can bring in before they turn into paying studios. */
  maxPendingPerReferrer: 25,
} as const;

/** A random code of `length` characters from an alphabet without look-alike letters. */
export function randomCode(length: number): string {
  return [...randomBytes(length)]
    .map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length])
    .join('');
}

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Referral codes are stored as shown (REF-XXXXXX) so they can be looked up exactly. */
function referralLookup(code: string): string | null {
  const normalized = normalizeCode(code);
  if (!normalized.startsWith('REF') || normalized.length !== 9) return null;
  return `REF-${normalized.slice(3)}`;
}

/**
 * Decides who may create an account. With invite-only off, anyone may, and a referral code is
 * recorded if one was given. Invite-only is the default and requires an unused admin invite.
 * Referral codes and pending studio invitations do not authorize account creation.
 */
export class AccessService {
  private readonly clock: () => Date;
  private readonly defaultInviteOnly: boolean;
  private readonly admins: ReadonlySet<string>;

  constructor(
    private readonly db: DatabaseClient,
    options: {
      clock?: () => Date;
      /** Used until an admin sets the invite-only switch (REGISTRATION). */
      defaultInviteOnly?: boolean;
      /** Platform admins (PLATFORM_ADMIN_EMAILS) can always create their own account. */
      admins?: readonly string[];
    } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.defaultInviteOnly = options.defaultInviteOnly ?? true;
    this.admins = new Set((options.admins ?? []).map((email) => email.toLowerCase()));
  }

  async inviteOnly(client: DatabaseClient | TransactionClient = this.db): Promise<boolean> {
    const flag = await client.featureFlag.findUnique({ where: { key: INVITE_ONLY_FLAG } });
    return flag?.enabled ?? this.defaultInviteOnly;
  }

  async admit(
    tx: TransactionClient,
    input: { userId: string; email: string; code: string | null },
  ): Promise<void> {
    const now = this.clock();
    const inviteOnly = await this.inviteOnly(tx);
    const code = input.code?.trim() ?? '';

    if (code) {
      if (await this.useAccessInvite(tx, input, code, now)) return;
      if (!inviteOnly && (await this.recordReferral(tx, input, code))) return;
      throw new AppError('validation_failed', 'That invite code isn’t valid.', [
        { path: 'accessCode', message: 'Enter a valid, unused invite code' },
      ]);
    }
    if (!inviteOnly) return;
    // Platform admins (PLATFORM_ADMIN_EMAILS) can always create their own account.
    if (this.admins.has(input.email.toLowerCase())) return;

    throw new AppError('forbidden', 'shipLua is invite-only right now. Enter your invite code.', [
      { path: 'accessCode', message: 'An invite code is needed to sign up' },
    ]);
  }

  private async useAccessInvite(
    tx: TransactionClient,
    input: { userId: string; email: string },
    code: string,
    now: Date,
  ): Promise<boolean> {
    const invite = await tx.accessInvite.findUnique({ where: { codeHash: hashBetaCode(code) } });
    if (!invite) return false;
    const target = invite.orgId
      ? await tx.organization.findFirst({
          where: { id: invite.orgId, deletedAt: null },
          select: { id: true },
        })
      : null;
    const unusable =
      (invite.orgId !== null && !target) ||
      invite.revokedAt !== null ||
      (invite.expiresAt !== null && invite.expiresAt <= now) ||
      (invite.email !== null && invite.email !== input.email);
    if (unusable) {
      throw new AppError('validation_failed', 'That invite has expired or isn’t for this email.', [
        { path: 'accessCode', message: 'Ask for a new invite' },
      ]);
    }
    // A row-locked conditional update enforces the limit even for concurrent signups.
    const counted = await tx.accessInvite.updateMany({
      where: {
        id: invite.id,
        revokedAt: null,
        uses: { lt: invite.maxUses },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { uses: { increment: 1 } },
    });
    if (counted.count !== 1) {
      throw new AppError('validation_failed', 'That invite has been used up.', [
        { path: 'accessCode', message: 'Ask for a new invite' },
      ]);
    }
    await tx.accessInviteUse.create({
      data: {
        id: uuidv7(),
        inviteId: invite.id,
        userId: input.userId,
        credits: invite.credits,
        targetOrgId: invite.orgId,
        createdAt: now,
      },
    });
    if (target) {
      await tx.membership.create({
        data: { id: uuidv7(), orgId: target.id, userId: input.userId, role: invite.role },
      });
    }
    return true;
  }

  private async recordReferral(
    tx: TransactionClient,
    input: { userId: string; email: string },
    code: string,
  ): Promise<boolean> {
    const lookup = referralLookup(code);
    if (!lookup) return false;
    const referral = await tx.referralCode.findUnique({
      where: { code: lookup },
      include: { user: { select: { status: true, deletedAt: true, email: true } } },
    });
    if (
      !referral ||
      referral.disabledAt !== null ||
      referral.user.status !== 'ACTIVE' ||
      referral.user.deletedAt !== null
    ) {
      return false;
    }
    if (referral.user.email === input.email) return false;
    const open = await tx.referral.count({
      where: { referrerUserId: referral.userId, status: { in: ['PENDING', 'QUALIFIED'] } },
    });
    if (open >= REFERRAL_RULES.maxPendingPerReferrer) {
      throw new AppError('validation_failed', 'That referral code can’t take more sign-ups now.', [
        { path: 'accessCode', message: 'Ask for an invite instead' },
      ]);
    }
    await tx.referral.create({
      data: {
        id: uuidv7(),
        codeId: referral.id,
        referrerUserId: referral.userId,
        referredUserId: input.userId,
      },
    });
    return true;
  }
}
