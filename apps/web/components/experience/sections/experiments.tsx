'use client';

import { FlaskConical } from 'lucide-react';
import { SdkToolPage } from '../sdk-tool';

export function ExperimentsPage() {
  return (
    <SdkToolPage
      title="A/B testing"
      description="Two versions side by side, and the numbers that decide between them."
      savedLabel="Experiments"
      savedEmpty="No experiments yet"
      icon={FlaskConical}
      areaTitle="Results"
      areaDetail="ShipLua assigns players to variants through the SDK and measures each one from the events your game sends. Starting a test always needs a person to approve it."
      fills={[
        'Variants with their share of players and the goal metric',
        'Lift with a confidence interval, and when the result is reliable',
        'A decision log: shipped, rolled back, or run again',
      ]}
    />
  );
}
