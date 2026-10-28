import 'server-only';
import { MarketTrendInsightsSchema, type MarketTrendInsights } from '@luaflow/contracts';
import { serverApiOrigin } from './api-origin';

export async function getPublicMarketInsights(): Promise<MarketTrendInsights | null> {
  const origin = serverApiOrigin();
  if (!origin) return null;
  try {
    const response = await fetch(`${origin}/v1/public/market-trend-insights`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    return MarketTrendInsightsSchema.parse(await response.json());
  } catch {
    return null;
  }
}
