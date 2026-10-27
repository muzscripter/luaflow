'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useOrg } from '@/components/app/org-context';
import { Conversations } from '@/components/ops/conversations';
import { ErrorState } from '@/components/states';
import { Skeleton } from '@/components/ui/misc';
import { useAgents } from '@/lib/agents';

/** The AI workspace: conversations at full height, scoped to the studio and what the member picks. */
function Workspace() {
  const { org, href } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const agents = useAgents(org.id);
  const view = params.get('c') ?? undefined;
  const provider = agents.data?.provider;

  if (agents.isPending) return <Skeleton className="m-6 h-96" />;
  if (provider === 'off') {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <ErrorState title="AI is not set up on this server">
          An administrator needs to add an Anthropic API key. Tasks, releases and audits keep
          working without it.
        </ErrorState>
      </div>
    );
  }
  return (
    <div className="min-h-0 flex-1">
      <h1 className="sr-only">AI workspace</h1>
      <Conversations
        layout="page"
        view={view}
        demo={provider === 'mock'}
        onSelect={(next) =>
          router.replace(next ? `${pathname}?c=${next}` : pathname, { scroll: false })
        }
        onOpenRun={(runId) => router.push(href(`/operations?tab=runs&run=${runId}`))}
      />
    </div>
  );
}

export default function AiWorkspacePage() {
  return (
    <Suspense>
      <Workspace />
    </Suspense>
  );
}
