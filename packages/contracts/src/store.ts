import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Game passes and developer products (read-only, from Roblox) ─────────────

export const StoreQuerySchema = z
  .object({
    projectId: IdSchema,
    /** "1" reads Roblox again instead of the copy from the last few minutes. */
    refresh: z.enum(['1']).optional(),
  })
  .strict();
export type StoreQuery = z.infer<typeof StoreQuerySchema>;

export const StoreItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Default price in Robux; null when Roblox reports none. */
  priceInRobux: z.number().int().nullable(),
  isForSale: z.boolean(),
  /** Roblox sets the price per region and over time. */
  managedPricing: z.boolean(),
  iconAssetId: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type StoreItemDto = z.infer<typeof StoreItemSchema>;

export const StoreSectionSchema = z.object({
  state: z.enum(['ready', 'needs_universe', 'needs_connection', 'needs_scope', 'error']),
  /** One plain sentence: what was read, or what a person has to do. */
  detail: z.string(),
  items: z.array(StoreItemSchema),
  /** More than shipLua reads (500). */
  truncated: z.boolean(),
});
export type StoreSectionDto = z.infer<typeof StoreSectionSchema>;

export const GameStoreSchema = z.object({
  gamePasses: StoreSectionSchema,
  developerProducts: StoreSectionSchema,
  /** When Roblox was read; null when nothing could be read. */
  fetchedAt: z.string().nullable(),
  /** Read from the mock Roblox adapter: invented data. */
  isMock: z.boolean(),
});
export type GameStoreDto = z.infer<typeof GameStoreSchema>;
