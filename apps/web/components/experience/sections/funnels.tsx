'use client';

import { Filter } from 'lucide-react';
import { SdkToolPage } from '../sdk-tool';

export function FunnelsPage() {
  return (
    <SdkToolPage
      title="Funnels"
      description="Where players drop off between the steps you care about, from first join to first purchase."
      savedLabel="Saved funnels"
      savedEmpty="No funnels yet"
      icon={Filter}
      areaTitle="Funnel"
      areaDetail="Funnels are built from the step events your game sends. Roblox’s analytics report daily totals, not each player’s path."
      fills={[
        'Conversion from each step to the next',
        'Drop-off between steps, with the step that loses most marked',
        'Time between steps, and the same funnel after each release',
      ]}
    />
  );
}
