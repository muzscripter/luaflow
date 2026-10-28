import { z } from 'zod';

/** Public website: games shown on the homepage, with live numbers read from Roblox. */
export const ShowcaseGameSchema = z.object({
  universeId: z.string(),
  name: z.string(),
  studio: z.string(),
  url: z.url(),
  iconUrl: z.url().nullable(),
  /** 16:9 game picture from Roblox; null when there is none. */
  thumbnailUrl: z.url().nullable(),
  /** Every wide picture Roblox has for the game (first is thumbnailUrl), at most 10. */
  media: z.array(z.url()).max(10).default([]),
  /** Players in the game right now; null when Roblox could not be reached. */
  playing: z.number().int().nonnegative().nullable(),
  visits: z.number().int().nonnegative().nullable(),
});
export type ShowcaseGameDto = z.infer<typeof ShowcaseGameSchema>;

export const ShowcaseResponseSchema = z.object({
  games: z.array(ShowcaseGameSchema),
  studios: z.array(z.string()),
  totals: z.object({
    playing: z.number().int().nonnegative().nullable(),
    visits: z.number().int().nonnegative().nullable(),
  }),
  /** True when the numbers are a labelled local-development sample, never in production. */
  isDemo: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export type ShowcaseResponse = z.infer<typeof ShowcaseResponseSchema>;

export const ContactRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name').max(100),
    email: z.email('Enter a valid email').max(254),
    subject: z.string().trim().min(1, 'Add a subject').max(150),
    message: z.string().trim().min(10, 'Tell us a little more').max(5000),
    /** Honeypot field: hidden from people, filled by bots. */
    website: z.string().max(200).optional(),
  })
  .strict();
export type ContactRequest = z.infer<typeof ContactRequestSchema>;

/** Paid plans a studio can ask to hear about. Matches BillingPlan, without the free plan. */
export const WAITLIST_PLANS = ['CREATOR', 'STUDIO', 'STUDIO_PRO'] as const;
export type WaitlistPlan = (typeof WAITLIST_PLANS)[number];

export const WaitlistRequestSchema = z
  .object({
    email: z.email('Enter a valid email').max(254),
    plan: z.enum(WAITLIST_PLANS),
    /** Honeypot field: hidden from people, filled by bots. */
    website: z.string().max(200).optional(),
  })
  .strict();
export type WaitlistRequest = z.infer<typeof WaitlistRequestSchema>;
