import type { Metadata } from 'next';
import { MarketSection } from '@/components/site/market-section';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('marketplace');

export const revalidate = 60;

/** Public Market overview; the section moved here from the homepage. */
export default function MarketPage() {
  return (
    <div className="pt-8">
      <h1 className="sr-only">Market</h1>
      <MarketSection />
    </div>
  );
}
