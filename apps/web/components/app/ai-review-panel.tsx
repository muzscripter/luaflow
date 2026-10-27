'use client';

import type { AiReviewFindingDto, SeverityDto } from '@luaflow/contracts';
import { ChevronDown, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge } from '@/components/states';
import { CodeBlock } from '@/components/ui/code-block';
import { SeverityBadge } from '@/components/ui/severity';
import { ThoughtLine } from '@/components/ui/thought-line';
import { cn } from '@/lib/cn';
import { plural } from '@/lib/format';
import { useAiReview } from '@/lib/queries';

const CATEGORY: Record<AiReviewFindingDto['category'], string> = {
  security: 'Exploit',
  data: 'Data saves',
  monetization: 'Purchases',
  network: 'Network',
  memory: 'Memory',
  stability: 'Crashes',
  performance: 'Performance',
};

function Item({ finding }: { finding: AiReviewFindingDto }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-2"
      >
        <SeverityBadge
          severity={finding.severity.toUpperCase() as SeverityDto}
          className="mt-0.5 shrink-0"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-fg">{finding.title}</span>
          <span className="mt-0.5 block truncate font-mono text-2xs text-fg-3">
            {CATEGORY[finding.category]} · {finding.scriptPath}:{finding.line}
            {finding.confidence === 'low' ? ' · unsure' : ''}
          </span>
        </span>
        <ChevronDown
          className={cn(
            'mt-1 size-4 shrink-0 text-fg-3 transition-transform',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>
      {open ? (
        <div className="space-y-3 px-4 pb-4 sm:pl-[5.5rem]">
          <CodeBlock
            lines={finding.excerpt.lines}
            startLine={finding.excerpt.startLine}
            highlight={finding.line}
            label={`${finding.scriptPath}:${finding.line}`}
          />
          <p className="text-sm text-fg-2">{finding.explanation}</p>
          <div className="rounded-md bg-bg-subtle hairline p-3">
            <p className="text-2xs font-medium text-fg-3">Suggested fix</p>
            <p className="mt-1 text-sm whitespace-pre-wrap text-fg">{finding.fix}</p>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** AI review of one audit run. Hidden when none was asked for. */
export function AiReviewPanel({ projectId, runId }: { projectId: string; runId: string }) {
  const { org } = useOrg();
  const query = useAiReview(org.id, projectId, runId);
  const review = query.data?.review;
  if (!review) {
    return null;
  }
  const working = review.status === 'QUEUED' || review.status === 'RUNNING';
  return (
    <section aria-label="AI review" className="overflow-hidden rounded-lg bg-surface hairline">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-medium text-fg">
            <Sparkles className="size-4 text-fg-2" aria-hidden />
            AI review
          </h2>
          <p className="mt-0.5 text-xs text-fg-3">
            {plural(review.scriptCount, 'script')} read
            {review.scriptsSkipped > 0 ? `, ${review.scriptsSkipped} more left out to fit` : ''}.
            Suggestions to check, not proof; the scripts were erased after the review.
          </p>
        </div>
        {review.isMock ? <DemoDataBadge label="Demo review" /> : null}
      </header>
      {working ? (
        <div className="px-4 py-5">
          {/* Steps come from the review's real status, never invented progress. */}
          <ThoughtLine
            label={review.status === 'QUEUED' ? 'Waiting for a worker' : 'Reviewing scripts'}
            steps={
              review.status === 'RUNNING'
                ? [
                    'Picked up by a worker',
                    `Reading the ${plural(review.scriptCount, 'riskiest script')}`,
                  ]
                : []
            }
            collapsible={false}
            showTimer={false}
            fontSize={14}
          />
          <p className="mt-2 text-xs text-fg-3">This usually takes a minute or two.</p>
        </div>
      ) : review.status === 'FAILED' ? (
        <p className="px-4 py-6 text-sm text-danger">{review.errorMessage}</p>
      ) : (
        <>
          {review.summary ? (
            <p className="border-b border-line px-4 py-3 text-sm text-fg-2">{review.summary}</p>
          ) : null}
          {review.findings.length === 0 ? (
            <p className="px-4 py-6 text-sm text-fg-3">
              The AI found nothing beyond the rules above.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {review.findings.map((finding) => (
                <Item
                  key={`${finding.check}:${finding.scriptPath}:${finding.line}`}
                  finding={finding}
                />
              ))}
            </ul>
          )}
          {review.droppedCount > 0 ? (
            <p className="border-t border-line px-4 py-2 text-xs text-fg-3">
              {plural(review.droppedCount, 'suggestion')} pointed at code that was not sent and
              {review.droppedCount === 1 ? ' was' : ' were'} left out.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
