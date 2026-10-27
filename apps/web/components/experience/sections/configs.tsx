'use client';

import { SlidersHorizontal } from 'lucide-react';
import { SdkToolPage } from '../sdk-tool';

export function ConfigsPage() {
  return (
    <SdkToolPage
      title="Remote configs"
      description="Prices, timers and difficulty you can change live, without a new release."
      savedLabel="Configs"
      savedEmpty="No configs yet"
      icon={SlidersHorizontal}
      areaTitle="Config values"
      areaDetail="Your servers read config values through the SDK, so a change reaches players without publishing. Publishing a change always needs a person."
      fills={[
        'Each value with its default and per-segment overrides',
        'Every published version, with a one-click rollback',
        'Which servers have picked up the latest version',
      ]}
    />
  );
}
