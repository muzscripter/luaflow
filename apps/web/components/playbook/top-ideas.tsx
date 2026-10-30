'use client';

import { Lightbulb } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { usePlaybookCheck } from '@/lib/playbook';

const SHOWN = 3;

/**
 * The game's most urgent Playbook ideas, for the Brain briefing. Ideas are general guidance that
 * fits this game, not measurements; the Playbook page has the detail and the checklist.
 */
export function PlaybookTopIdeas({
  projectId,
  playbookHref,
}: {
  projectId: string;
  playbookHref: string;
}) {
  const { org } = useOrg();
  const check = usePlaybookCheck(org.id, projectId);
  const ideas = (check.data?.ideas ?? []).slice(0, SHOWN);
  if (ideas.length === 0) return null;
  return (
    <section aria-labelledby="briefing-ideas" className="min-w-0 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-2">
        <h4 id="briefing-ideas" className="text-xs font-medium text-fg-3">
          Top ideas from the Playbook
        </h4>
        <Link
          href={playbookHref}
          className="text-2xs text-fg-3 underline-offset-2 hover:text-fg hover:underline"
        >
          Playbook
        </Link>
      </div>
      <ol className="mt-2 space-y-2">
        {ideas.map((idea) => (
          <li key={idea.entry} className="flex min-w-0 gap-2">
            <Lightbulb aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
            <span className="min-w-0">
              <span className="block text-sm text-fg">{idea.title}</span>
              <span className="block text-xs text-fg-3">{idea.because}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
