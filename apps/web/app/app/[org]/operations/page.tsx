'use client';

import { ListChecks } from 'lucide-react';
import { ComingSoon } from '@/components/app/coming-soon';

const STAGES = ['Proposed', 'Validated', 'Approved', 'Applied', 'Verified'];

export default function OperationsPage() {
  return (
    <>
      <ComingSoon
        title="AI Operations"
        icon={ListChecks}
        summary="Plans to fix findings and run routine work, written by an AI agent and carried out only after a person on your team approves each change."
        points={[
          'Every operation moves through five stages: proposed, validated, approved, applied and verified. Nothing skips a stage.',
          'Approval is always a person. The agent cannot approve its own work, raise its own permissions or touch a live game without sign-off.',
          'Changes are validated against a fresh audit before approval and verified by another audit after.',
          'Prices are never changed automatically.',
        ]}
        dependsOn="Roblox connections and the background job system, both in development."
        today="Each finding already includes a proposed fix you can review and apply in Studio yourself."
      />
      <div className="mx-auto -mt-2 max-w-6xl px-4 pb-10 sm:px-6 lg:px-8">
        <ol
          aria-label="Operation lifecycle"
          className="flex flex-wrap items-center gap-2 font-mono text-2xs text-fg-3 uppercase"
        >
          {STAGES.map((stage, index) => (
            <li key={stage} className="flex items-center gap-2">
              <span className="rounded-sm px-2 py-1 hairline">{stage}</span>
              {index < STAGES.length - 1 ? <span aria-hidden>→</span> : null}
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
