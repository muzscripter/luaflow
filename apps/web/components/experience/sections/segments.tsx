'use client';

import { Users } from 'lucide-react';
import { SdkToolPage } from '../sdk-tool';

export function SegmentsPage() {
  return (
    <SdkToolPage
      title="Segments"
      description="Groups of players by who they are and what they did, to filter every chart and to target tests."
      savedLabel="Segments"
      savedEmpty="No segments yet"
      icon={Users}
      areaTitle="Segment builder"
      areaDetail="Segments are rules over the players and events your game sends, such as payers, new players or everyone who reached level 10."
      fills={[
        'Rules on events, properties and spend, with a live size estimate',
        'Any chart filtered to one segment',
        'Segments as targets for A/B tests and remote configs',
      ]}
    />
  );
}
