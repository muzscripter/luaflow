'use client';

import { Sparkles } from 'lucide-react';
import { ComingSoon } from '@/components/app/coming-soon';

const STAGES = [
  'Observe',
  'Investigate',
  'Plan',
  'Propose',
  'Approve',
  'Execute',
  'Verify',
  'Report',
];

export default function OperationsPage() {
  return (
    <>
      <ComingSoon
        title="AI Operations"
        icon={Sparkles}
        summary="Agents that know your studio, its experiences, releases and team. They investigate a question, plan the work and propose tasks or changes, and nothing happens until a person approves it."
        points={[
          'Ask "What needs my attention today?", "Are we ready to ship Friday?" or "Why did retention drop?" and get an answer that cites the tasks, findings and metrics it used.',
          'Every run records what triggered it, what it read, what it concluded, what it proposes, which permission each action needs, who approved it and what happened.',
          'Approval is always a person with the right role. An agent cannot approve its own work, raise its own permissions or change a live game, price or product.',
          'Correlation is never presented as cause. Estimates come with how confident the agent is and why.',
        ]}
        dependsOn="The shared agent runtime with approvals and run history (Phase 2). It builds on the tasks and releases that work today."
        today="Tasks, releases with readiness checks, Guardian findings turned into tasks, and the per-experience assistant for update plans and feedback themes."
      />
      <div className="mx-auto -mt-2 max-w-6xl px-4 pb-10 sm:px-6 lg:px-8">
        <ol
          aria-label="Operation lifecycle"
          className="flex flex-wrap items-center gap-2 text-2xs text-fg-3"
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
