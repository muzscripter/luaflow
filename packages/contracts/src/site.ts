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

/**
 * Public /security page badges. Never includes keys, client ids, or other secrets — only
 * whether the control is live, waiting on Roblox app review, or off because the key service
 * is not configured.
 */
export const SecurityControlStateSchema = z.enum(['live', 'pending_approval', 'unavailable']);
export type SecurityControlState = z.infer<typeof SecurityControlStateSchema>;

export const PublicSecurityControlsSchema = z.object({
  twoFactor: SecurityControlStateSchema,
  robloxAccess: SecurityControlStateSchema,
  keyService: z.enum(['configured', 'missing']),
});
export type PublicSecurityControls = z.infer<typeof PublicSecurityControlsSchema>;
