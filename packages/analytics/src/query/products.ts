import type { ProductsResultDto } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import { parseProduct } from './products-math.js';
import { eventScope } from './sql.js';
import { instantRange } from './time.js';

const MAX_PRODUCTS = 200;

/**
 * Purchase events (LIVE) by product name, with totals. Robux are prices paid by players before
 * the Roblox fee, not payout. Active users and ARPDAU come from analytics_player_days.
 */
export async function computeProducts(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  from: string,
  to: string,
): Promise<ProductsResultDto> {
  const { start, end } = instantRange(from, to);
  const scope = Prisma.sql`${eventScope(orgId, projectId, 'LIVE', start, end)} AND e.category = 'purchase'`;
  const products = await tx.$queryRaw<
    { name: string; purchases: number; buyers: number; robux: number; first_at: number | null }[]
  >(Prisma.sql`
    SELECT e.name, count(*)::int AS purchases, count(DISTINCT e.player_key)::int AS buyers,
      coalesce(sum(e.value), 0)::float8 AS robux,
      (extract(epoch FROM min(e.occurred_at)) * 1000)::float8 AS first_at
    FROM analytics_events e WHERE ${scope}
    GROUP BY e.name ORDER BY robux DESC, purchases DESC, e.name ASC
    LIMIT ${MAX_PRODUCTS}`);
  const [totals] = await tx.$queryRaw<{ robux: number; purchases: number; payers: number }[]>(
    Prisma.sql`
      SELECT coalesce(sum(e.value), 0)::float8 AS robux, count(*)::int AS purchases,
        count(DISTINCT e.player_key)::int AS payers
      FROM analytics_events e WHERE ${scope}`,
  );
  const [active] = await tx.$queryRaw<{ users: number; user_days: number }[]>(Prisma.sql`
    SELECT count(DISTINCT d.player_key)::int AS users, count(*)::int AS user_days
    FROM analytics_player_days d
    WHERE d.org_id = ${orgId}::uuid AND d.project_id = ${projectId}::uuid
      AND d.day BETWEEN ${from}::date AND ${to}::date`);
  const [firstTime] = await tx.$queryRaw<{ n: number }[]>(Prisma.sql`
    SELECT count(*)::int AS n FROM (
      SELECT f.player_key FROM analytics_events f
      WHERE f.org_id = ${orgId}::uuid AND f.project_id = ${projectId}::uuid
        AND f.environment = 'LIVE'::"AnalyticsEnvironment" AND f.category = 'purchase'
        AND f.player_key IN (SELECT e.player_key FROM analytics_events e WHERE ${scope})
      GROUP BY f.player_key
      HAVING min(f.occurred_at) >= ${start.toISOString()}::timestamptz
    ) first_buyers`);

  const robux = totals?.robux ?? 0;
  const payers = totals?.payers ?? 0;
  const activeUsers = active?.users ?? 0;
  const userDays = active?.user_days ?? 0;
  return {
    totals: {
      robux,
      purchases: totals?.purchases ?? 0,
      payers,
      activeUsers,
      arpdau: userDays > 0 ? robux / userDays : null,
      arppu: payers > 0 ? robux / payers : null,
      payerConversion: activeUsers > 0 ? payers / activeUsers : null,
      firstTimePayers: firstTime?.n ?? 0,
    },
    products: products.map((row) => ({
      name: row.name,
      ...parseProduct(row.name),
      purchases: row.purchases,
      buyers: row.buyers,
      robux: row.robux,
      conversion: activeUsers > 0 ? row.buyers / activeUsers : null,
      firstPurchaseAt: row.first_at === null ? null : new Date(row.first_at).toISOString(),
      revenueShare: robux > 0 ? row.robux / robux : 0,
    })),
    meta: {
      isDemo: false,
      notes:
        products.length === MAX_PRODUCTS
          ? [`Showing the top ${MAX_PRODUCTS} products by Robux.`]
          : [],
    },
  };
}
