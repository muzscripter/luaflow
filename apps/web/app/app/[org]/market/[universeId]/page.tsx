'use client';

import { useParams } from 'next/navigation';
import { GameIntelPage } from '@/components/market/game-intel-page';

export default function Page() {
  const { universeId } = useParams<{ universeId: string }>();
  return <GameIntelPage universeId={universeId} />;
}
