'use client';

import { useParams } from 'next/navigation';
import { MarketGamePage } from '@/components/market/market-game-page';

export default function Page() {
  const { universeId } = useParams<{ universeId: string }>();
  return <MarketGamePage universeId={universeId} />;
}
