'use client';

import { CalendarRange } from 'lucide-react';
import { ComingSoon } from '@/components/app/coming-soon';

export default function LiveOpsPage() {
  return (
    <ComingSoon
      title="LiveOps"
      icon={CalendarRange}
      summary="Plan weekend events, limited-time items, seasons and shop rotations on one calendar, with the build work, rewards, owners and goals attached to each event."
      points={[
        'An event builder: experience, dates in your studio timezone, rewards, related products, audience, required tasks, owners and performance goals.',
        'Ask for an event plan and get mechanics, timing, rewards, tasks, testing and promotion as a proposal you can edit, approve and turn into a release with its task board.',
        'Reminders before each start and end, and a before-and-after comparison once the event is over.',
        'Turning an event on inside the game will need an installed ShipLua module in your place. A website cannot switch live game servers by itself, and ShipLua will not pretend to.',
      ]}
      dependsOn="The agent runtime (Phase 2) for event proposals, and an opt-in in-game module for activation and event metrics."
      today="Plan an event as a release with a target date, add its build tasks and track readiness on the Releases page."
    />
  );
}
