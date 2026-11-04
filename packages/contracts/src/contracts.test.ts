import { describe, expect, it } from 'vitest';
import {
  AdminCreateAccessInviteRequestSchema,
  AdminRevokeAccessInvitesRequestSchema,
  UniverseIdSchema,
  ContactRequestSchema,
  CreateOrgRequestSchema,
  LoginRequestSchema,
  OrgSlugSchema,
  ROBLOX_RECONNECT_PROMPT,
  SignupRequestSchema,
  StartOAuthRequestSchema,
} from './index.js';

describe('contracts', () => {
  it('normalizes emails', () => {
    const parsed = LoginRequestSchema.parse({ email: '  Muz@Example.COM ', password: 'x' });
    expect(parsed.email).toBe('muz@example.com');
  });

  it('rejects unknown keys (mass assignment)', () => {
    const result = SignupRequestSchema.safeParse({
      email: 'a@example.com',
      password: 'long enough password',
      displayName: 'A',
      role: 'OWNER',
    });
    expect(result.success).toBe(false);
  });

  it('validates org slugs', () => {
    expect(OrgSlugSchema.safeParse('my-studio').success).toBe(true);
    expect(OrgSlugSchema.parse('My-Studio')).toBe('my-studio');
    for (const bad of ['ab', '-studio', 'studio-', 'my--studio', 'admin', 'has space', 'ümlaut']) {
      expect(OrgSlugSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('rejects control characters in names', () => {
    expect(
      CreateOrgRequestSchema.safeParse({ name: 'Bad\u0000Name', slug: 'good-slug' }).success,
    ).toBe(false);
  });

  it('rejects header-breaking characters on the contact form', () => {
    const base = {
      name: 'Ada',
      email: 'ada@example.com',
      subject: 'Hello',
      message: 'This is a real message.',
    };
    expect(ContactRequestSchema.safeParse(base).success).toBe(true);
    expect(ContactRequestSchema.safeParse({ ...base, name: 'Ada\r\nBcc: x' }).success).toBe(false);
    expect(ContactRequestSchema.safeParse({ ...base, subject: 'Hi\nBcc: x' }).success).toBe(false);
    expect(ContactRequestSchema.safeParse({ ...base, message: 'ok\u0000no' }).success).toBe(false);
  });
});

describe('universe ids', () => {
  it('rejects non-numeric ids instead of throwing', () => {
    expect(UniverseIdSchema.safeParse('abc').success).toBe(false);
    expect(UniverseIdSchema.safeParse('9223372036854775808').success).toBe(false);
    expect(UniverseIdSchema.safeParse('994732206').success).toBe(true);
  });
});

describe('admin invite creation', () => {
  it('defaults to one use and validates signup limits and role options', () => {
    const input = { label: 'Beta tester', email: null, expiresInDays: 7 };
    expect(AdminCreateAccessInviteRequestSchema.parse(input).maxUses).toBe(1);
    expect(
      AdminCreateAccessInviteRequestSchema.parse({
        ...input,
        maxUses: 5,
        credits: 250,
        role: 'ANALYST',
      }).maxUses,
    ).toBe(5);
    expect(AdminCreateAccessInviteRequestSchema.safeParse({ ...input, credits: -1 }).success).toBe(
      false,
    );
    expect(
      AdminCreateAccessInviteRequestSchema.safeParse({ ...input, role: 'OWNER' }).success,
    ).toBe(false);
    expect(AdminCreateAccessInviteRequestSchema.safeParse({ ...input, maxUses: 0 }).success).toBe(
      false,
    );
  });
});

describe('admin bulk invite revoke', () => {
  const id = '0190b3b4-0000-7000-8000-000000000001';
  it('takes 1 to 200 ids and nothing else', () => {
    const parse = (value: unknown) =>
      AdminRevokeAccessInvitesRequestSchema.safeParse(value).success;
    expect(parse({ ids: [id] })).toBe(true);
    expect(parse({ ids: Array.from({ length: 200 }, () => id) })).toBe(true);
    expect(parse({ ids: Array.from({ length: 201 }, () => id) })).toBe(false);
    expect(parse({ ids: [] })).toBe(false);
    expect(parse({ ids: ['not-an-id'] })).toBe(false);
    expect(parse({ ids: [id], codes: ['x'] })).toBe(false);
  });
});

describe('Roblox OAuth reconnect prompt', () => {
  it('accepts login consent select_account and rejects consent alone', () => {
    const base = { returnTo: '/app/studio/experiences/x/integration' };
    expect(StartOAuthRequestSchema.parse({ ...base, prompt: ROBLOX_RECONNECT_PROMPT }).prompt).toBe(
      'login consent select_account',
    );
    expect(StartOAuthRequestSchema.safeParse({ ...base, prompt: 'consent' }).success).toBe(false);
    expect(StartOAuthRequestSchema.safeParse(base).success).toBe(true);
  });
});
