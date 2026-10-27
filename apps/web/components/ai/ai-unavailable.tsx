'use client';

import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';

/**
 * Why the assistant cannot answer, said honestly, with the one step that helps. "Off on the
 * server" means the server has no AI provider key, which only whoever runs ShipLua can add; no
 * member can fix it from here, so the action points at the work that still runs. "Off for the
 * studio" is a studio setting that owners and admins can change.
 */
export function AiUnavailable({ reason }: { reason: 'server' | 'studio' }) {
  const { href, can } = useOrg();
  if (reason === 'studio') {
    return (
      <ErrorState
        title="AI is turned off for this studio"
        action={
          can('org.update') ? (
            <Button asChild size="sm">
              <Link href={href('/settings?tab=ai')}>Turn it on in AI settings</Link>
            </Button>
          ) : null
        }
      >
        {can('org.update')
          ? 'You can turn it back on in the studio’s AI settings.'
          : 'An owner or admin of this studio can turn it back on in the studio’s AI settings.'}
      </ErrorState>
    );
  }
  return (
    <ErrorState
      title="AI isn’t available on this ShipLua server yet"
      action={
        <Button asChild size="sm" variant="secondary">
          <Link href={href('/tasks')}>Go to tasks</Link>
        </Button>
      }
    >
      Whoever runs this ShipLua server turns AI on by adding an Anthropic API key to its settings.
      Nobody in the studio can change this from here. Tasks, releases, LiveOps and code reviews work
      without it.
    </ErrorState>
  );
}
