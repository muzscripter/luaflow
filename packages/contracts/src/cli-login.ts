import { z } from 'zod';
import { IdSchema } from './common.js';
import { StudioUserCodeSchema } from './studio.js';

/**
 * `shiplua` signs itself in with a short code that a signed-in member approves on the website
 * (the device-code pattern the Studio plugin uses). The CLI then holds a personal shipLua token
 * for one studio, the same kind Settings › AI tools creates, revocable there.
 */

/** Every token a CLI sign-in creates starts with this label, so Settings can tell them apart. */
export const CLI_TOKEN_LABEL = 'shipLua CLI';

/** Whether an AI tool token came from `shiplua` signing in (see CLI_TOKEN_LABEL). */
export function isCliTokenLabel(label: string): boolean {
  return label === CLI_TOKEN_LABEL || label.startsWith(`${CLI_TOKEN_LABEL} · `);
}

const DeviceText = z
  .string()
  .trim()
  .max(64)
  .transform((value) => value.replace(/[^\w .,()+-]/g, '').slice(0, 64));

export const StartCliLoginSchema = z
  .object({
    deviceName: DeviceText.optional(),
    os: z.enum(['windows', 'macos', 'linux', 'other']).optional(),
    cliVersion: z
      .string()
      .trim()
      .regex(/^\d{1,4}(\.\d{1,4}){1,3}$/)
      .optional(),
  })
  .strict();
export type StartCliLogin = z.infer<typeof StartCliLoginSchema>;

export const CliLoginStartedSchema = z.object({
  deviceCode: z.string(),
  userCode: z.string(),
  verifyUrl: z.string(),
  expiresInSeconds: z.number().int(),
  intervalSeconds: z.number().int(),
});
export type CliLoginStarted = z.infer<typeof CliLoginStartedSchema>;

export const ClaimCliLoginSchema = z.object({ deviceCode: z.string().min(32).max(128) }).strict();

export const CliIdentitySchema = z.object({
  org: z.object({ id: IdSchema, name: z.string(), slug: z.string() }),
  user: z.object({ displayName: z.string() }),
  label: z.string(),
});
export type CliIdentityDto = z.infer<typeof CliIdentitySchema>;

export const CliLoginClaimSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('denied') }),
  z.object({ status: z.literal('expired') }),
  z.object({ status: z.literal('approved'), token: z.string(), identity: CliIdentitySchema }),
]);
export type CliLoginClaim = z.infer<typeof CliLoginClaimSchema>;

/** What the "Is this you?" page shows before the member approves. */
export const CliLoginInfoSchema = z.object({
  userCode: z.string(),
  deviceName: z.string().nullable(),
  os: z.string().nullable(),
  cliVersion: z.string().nullable(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export type CliLoginInfo = z.infer<typeof CliLoginInfoSchema>;

export const CliCodeParamsSchema = z
  .object({ orgId: IdSchema, userCode: StudioUserCodeSchema })
  .strict();
