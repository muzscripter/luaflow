import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });

afterAll(async () => {
  await db.$disconnect();
});

const sql = readFileSync(
  new URL('../prisma/migrations/20261104120000_answer_styles/migration.sql', import.meta.url),
  'utf8',
);
// The migration's own USING clause, run here against a temp table that holds the old values.
const using = /USING \(([\s\S]*?)\n {2}\);/.exec(sql)?.[1];

describe('answer styles migration', () => {
  it('maps old values to the nearest style', async () => {
    expect(using).toBeTruthy();
    const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
    const oldType = `agent_tone_old_${suffix}`;
    const table = `tone_map_${suffix}`;
    // Everything below is rolled back with the transaction; the new type name is the one the SQL uses.
    const rows = await db.$transaction(async (tx) => {
      // The app role cannot create objects in public, so the types live in the session's temp schema.
      await tx.$executeRawUnsafe(`SET LOCAL search_path = pg_temp, public`);
      await tx.$executeRawUnsafe(
        `CREATE TYPE pg_temp."AgentTone_new" AS ENUM ('UNDERSTANDING', 'PROFESSIONAL', 'SCIENTIST', 'LEARNING')`,
      );
      await tx.$executeRawUnsafe(
        `CREATE TYPE pg_temp.${oldType} AS ENUM ('CONCISE', 'BALANCED', 'DETAILED', 'UNDERSTANDING', 'SCIENTIST')`,
      );
      await tx.$executeRawUnsafe(`CREATE TEMP TABLE ${table} (id int, agent_tone ${oldType})`);
      await tx.$executeRawUnsafe(
        `INSERT INTO ${table} VALUES (1,'CONCISE'),(2,'BALANCED'),(3,'DETAILED'),(4,'UNDERSTANDING'),(5,'SCIENTIST')`,
      );
      await tx.$executeRawUnsafe(
        `ALTER TABLE ${table} ALTER COLUMN agent_tone TYPE "AgentTone_new" USING (${using})`,
      );
      const result = await tx.$queryRawUnsafe<{ id: number; agent_tone: string }[]>(
        `SELECT id, agent_tone::text AS agent_tone FROM ${table} ORDER BY id`,
      );
      await tx.$executeRawUnsafe(`DROP TABLE ${table}`);
      return result;
    });
    expect(rows).toEqual([
      { id: 1, agent_tone: 'PROFESSIONAL' },
      { id: 2, agent_tone: 'PROFESSIONAL' },
      { id: 3, agent_tone: 'LEARNING' },
      { id: 4, agent_tone: 'UNDERSTANDING' },
      { id: 5, agent_tone: 'SCIENTIST' },
    ]);
    expect(sql).toContain(`SET DEFAULT 'PROFESSIONAL'`);
  });
});
