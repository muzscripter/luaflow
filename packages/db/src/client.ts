import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export type DatabaseClient = PrismaClient;

export interface CreatePrismaClientOptions {
  databaseUrl: string;
  /** Max pool connections per process. */
  poolSize?: number;
  /** Abort statements that run longer than this, in milliseconds. */
  statementTimeoutMs?: number;
}

export function createPrismaClient(options: CreatePrismaClientOptions): DatabaseClient {
  const adapter = new PrismaPg({
    connectionString: options.databaseUrl,
    max: options.poolSize ?? 10,
    statement_timeout: options.statementTimeoutMs ?? 15_000,
    application_name: 'luaflow',
  });
  return new PrismaClient({ adapter });
}
