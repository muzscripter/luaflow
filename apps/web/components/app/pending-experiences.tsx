'use client';

import type { ExperienceCandidateDto } from '@luaflow/contracts';
import { Boxes, Check, Loader2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useCandidateActions, usePendingCandidates } from '@/lib/experience-candidates';
import { timeAgo } from '@/lib/format';
import { FormError } from './form-error';
import { useOrg } from './org-context';

/** One game Studio or an AI tool noticed: what was found, and Add or Not now. */
export function CandidateCard({
  candidate,
  onAdded,
}: {
  candidate: ExperienceCandidateDto;
  onAdded?: (projectId: string) => void;
}) {
  const { org, csrfToken, can, href } = useOrg();
  const router = useRouter();
  const { accept, dismiss } = useCandidateActions(org.id, csrfToken);
  const busy = accept.isPending || dismiss.isPending;
  const error = accept.error ?? dismiss.error;
  // Awaited rather than a per-call onSuccess: the card unmounts once the list refetches.
  const add = async () => {
    const project = await accept.mutateAsync(candidate.id).catch(() => null);
    if (!project) return;
    if (onAdded) onAdded(project.id);
    else router.push(href(`/experiences/${project.id}`));
  };

  return (
    <li className="rounded-lg bg-surface p-4 hairline">
      <div className="flex items-start gap-3">
        {candidate.iconUrl ? (
          <img src={candidate.iconUrl} alt="" className="size-12 shrink-0 rounded-md hairline" />
        ) : (
          <span className="grid size-12 shrink-0 place-items-center rounded-md bg-bg-subtle hairline">
            <Boxes className="size-5 text-fg-3" aria-hidden />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-fg">{candidate.name}</p>
          <p className="mt-0.5 text-xs text-fg-3">
            Found by {candidate.sourceLabel} {timeAgo(candidate.updatedAt)}
            {candidate.universeId ? (
              <>
                {' '}
                · universe <span className="font-mono">{candidate.universeId}</span>
              </>
            ) : null}
          </p>
        </div>
      </div>
      {candidate.steps.length > 0 ? (
        <ol className="mt-3 space-y-1">
          {candidate.steps.map((step) => (
            <li key={step.key} className="flex items-start gap-2 text-xs">
              {step.state === 'done' ? (
                <Check className="mt-px size-3.5 shrink-0 text-ok" aria-hidden />
              ) : step.state === 'running' ? (
                <Loader2 className="mt-px size-3.5 shrink-0 animate-spin text-fg-3" aria-hidden />
              ) : (
                <X className="mt-px size-3.5 shrink-0 text-danger" aria-hidden />
              )}
              <span className={cn(step.state === 'failed' ? 'text-fg' : 'text-fg-2')}>
                {step.label}
                {step.detail ? <span className="text-fg-3"> · {step.detail}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <FormError
        message={error ? (error instanceof ApiError ? error.body.message : 'Try again.') : null}
      />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {candidate.existingProjectId ? (
          <Button asChild size="sm" variant="primary">
            <Link href={href(`/experiences/${candidate.existingProjectId}`)}>
              Already added: open it
            </Link>
          </Button>
        ) : candidate.unpublished ? (
          <p className="text-xs text-fg-2">
            This place isn’t published yet. Publish it once from Studio (File › Publish to Roblox),
            then press Connect in the plugin again.
          </p>
        ) : can('project.create') ? (
          <Button size="sm" variant="primary" onClick={() => void add()} disabled={busy}>
            {accept.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Add {candidate.name}
          </Button>
        ) : (
          <p className="text-xs text-fg-2">An owner or admin can add it.</p>
        )}
        {can('project.create') ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => dismiss.mutate(candidate.id)}
            disabled={busy}
          >
            Not now
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** Games waiting to be added, shown above the experience list. Nothing when there are none. */
export function PendingExperiences() {
  const { org } = useOrg();
  const pending = usePendingCandidates(org.id, false);
  const items = pending.data ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="pending-experiences" className="mb-8">
      <h2 id="pending-experiences" className="mb-3 text-[15px] font-semibold tracking-tight">
        Found in Studio
      </h2>
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((candidate) => (
          <CandidateCard key={candidate.id} candidate={candidate} />
        ))}
      </ul>
    </section>
  );
}
