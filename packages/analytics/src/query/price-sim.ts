import type { PriceSimQuery, PriceSimResultDto } from '@luaflow/contracts';
import { Prisma, type TransactionClient } from '@luaflow/db';
import { groupBuyers } from './price-sim-math.js';
import { parseProduct } from './products-math.js';
import { eventScope } from './sql.js';
import { instantRange } from './time.js';

const MAX_PRODUCTS = 10;
/** Buyers read per product; enough for the estimate, small enough to stay fast. */
const MAX_BUYERS = 5000;

/**
 * Real spenders for the price simulator: the top products by Robux in the range, the price most
 * buyers paid, and each product's buyers grouped by tier, platform, region and the most they ever
 * paid for one item. LIVE SDK purchase events only; Robux are prices paid before Roblox's cut.
 */
export async function computePriceSim(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  q: PriceSimQuery,
): Promise<PriceSimResultDto> {
  const { start, end } = instantRange(q.from, q.to);
  const scope = Prisma.sql`${eventScope(orgId, projectId, 'LIVE', start, end)}
    AND e.category = 'purchase' AND e.value > 0 AND e.player_key IS NOT NULL`;
  const [totals] = await tx.$queryRaw<{ payers: number }[]>(Prisma.sql`
    SELECT count(DISTINCT e.player_key)::int AS payers FROM analytics_events e WHERE ${scope}`);
  const products = await tx.$queryRaw<
    { name: string; price: number; purchases: number; buyers: number }[]
  >(Prisma.sql`
    SELECT e.name, round(mode() WITHIN GROUP (ORDER BY e.value))::int AS price,
      count(*)::int AS purchases, count(DISTINCT e.player_key)::int AS buyers
    FROM analytics_events e WHERE ${scope}
    GROUP BY e.name ORDER BY sum(e.value) DESC, e.name ASC
    LIMIT ${MAX_PRODUCTS}`);

  const result: PriceSimResultDto['products'] = [];
  for (const product of products) {
    const rows = await tx.$queryRaw<
      { spent: number; platform: string | null; country: string | null; max_paid: number }[]
    >(Prisma.sql`
      WITH buyers AS (
        SELECT DISTINCT e.player_key FROM analytics_events e
        WHERE ${scope} AND e.name = ${product.name}
        LIMIT ${MAX_BUYERS}
      )
      SELECT coalesce(p.robux_spent, 0)::int AS spent, p.platform, p.country,
        coalesce((
          SELECT max(x.value) FROM analytics_events x
          WHERE x.org_id = ${orgId}::uuid AND x.project_id = ${projectId}::uuid
            AND x.environment = 'LIVE'::"AnalyticsEnvironment" AND x.category = 'purchase'
            AND x.player_key = b.player_key
        ), 0)::float8 AS max_paid
      FROM buyers b
      LEFT JOIN analytics_players p
        ON p.org_id = ${orgId}::uuid AND p.project_id = ${projectId}::uuid
        AND p.player_key = b.player_key`);
    result.push({
      name: product.name,
      ...parseProduct(product.name),
      price: product.price,
      purchases: product.purchases,
      buyers: product.buyers,
      groups: groupBuyers(
        rows.map((r) => ({
          spent: r.spent,
          platform: r.platform,
          country: r.country,
          maxPaid: r.max_paid,
        })),
      ),
    });
  }
  return { payers: totals?.payers ?? 0, products: result };
}
