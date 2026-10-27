import { z } from 'zod';
import { IdSchema } from './common.js';

/** What the AI keeps about a game between conversations. */
export const GameMemoryKindSchema = z.enum(['DECISION', 'TRIED', 'AVOID', 'FACT']);
export type GameMemoryKindDto = z.infer<typeof GameMemoryKindSchema>;

/** The AI only suggests; a member keeps a memory or removes it. */
export const GameMemoryStatusSchema = z.enum(['SUGGESTED', 'KEPT']);
export type GameMemoryStatusDto = z.infer<typeof GameMemoryStatusSchema>;

export const GAME_MEMORY_LIMIT = 100;

const MemoryText = z
  .string()
  .trim()
  .min(3)
  .max(300)
  .regex(/^[^\p{Cc}]+$/u, 'Text contains invalid characters');

export const CreateGameMemoryRequestSchema = z
  .object({ kind: GameMemoryKindSchema, text: MemoryText })
  .strict();
export type CreateGameMemoryRequest = z.infer<typeof CreateGameMemoryRequestSchema>;

export const UpdateGameMemoryRequestSchema = z
  .object({ status: z.literal('KEPT').optional(), text: MemoryText.optional() })
  .strict()
  .refine((value) => value.status !== undefined || value.text !== undefined, 'Nothing to update');
export type UpdateGameMemoryRequest = z.infer<typeof UpdateGameMemoryRequestSchema>;

export const GameMemoryParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, memoryId: IdSchema })
  .strict();

export const GameMemorySchema = z.object({
  id: IdSchema,
  kind: GameMemoryKindSchema,
  text: z.string(),
  status: GameMemoryStatusSchema,
  /** True when the AI suggested it. */
  fromAi: z.boolean(),
  createdBy: z.object({ id: IdSchema, displayName: z.string() }),
  createdAt: z.iso.datetime(),
});
export type GameMemoryDto = z.infer<typeof GameMemorySchema>;

export const GameMemoryListSchema = z.object({ items: z.array(GameMemorySchema) });
export type GameMemoryListDto = z.infer<typeof GameMemoryListSchema>;
