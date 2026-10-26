'use client';

import { Timer } from 'lucide-react';
import { ComingSoon } from '@/components/app/coming-soon';

export default function AutomationsPage() {
  return (
    <ComingSoon
      title="Automations"
      icon={Timer}
      summary="Recurring work that runs on its own: scheduled audits, alerts when a new critical issue appears, weekly summaries for your team."
      points={[
        'Scheduled audits from a connected repository or Roblox source, with results compared to the previous run.',
        'Email alerts for new critical and high findings.',
        'Every automated run is recorded in the activity log with the schedule that triggered it.',
      ]}
      dependsOn="The background job worker and email delivery, both in development."
      today="Upload an export any time; each audit is compared with the previous one automatically."
    />
  );
}
