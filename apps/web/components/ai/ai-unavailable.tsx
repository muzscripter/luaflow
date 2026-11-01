'use client';

import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';

/**
 * Why the assistant cannot answer, said honestly, with the one step that helps. "Off on the
 * server" means the server has no AI provider key, which only whoever runs shipLua can add; no
 * member can fix it from here, so the action points at the work that still runs. "Off for the
 * studio" is a studio setting that owners and admins can change. "Not on this plan" is
 * Individual, which has no shipLua-hosted AI: upgrade, or use an own key or AI tool.
 */
export function AiUnavailable({
  reason,
  message,
}: {
  reason: 'server' | 'studio' | 'plan';
  /** For "plan": the server's reason, which names the plan and what to do instead. */
  message?: string;
}) {
  const { href, can } = useOrg();
  if (reason === 'plan') {
    return (
      <ErrorState
        title="shipLua-hosted AI isn’t on this plan"
        action={
          <div className="flex flex-wrap gap-2">
            {can('billing.read') ? (
              <Button asChild size="sm">
                <Link href={href('/billing')}>See plans</Link>
              </Button>
            ) : null}
            <Button asChild size="sm" variant="secondary">
              <Link href="/docs/ai-setup">Use your own AI</Link>
            </Button>
          </div>
        }
      >
        {message ??
          'Upgrade on the Billing page, or use your own AI: your Anthropic key in the Studio plugin’s Agent tab, or Claude Code, Codex or Cursor through the hosted MCP.'}
      </ErrorState>
    );
  }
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
      title="AI isn’t available on this shipLua server yet"
      action={
        <Button asChild size="sm" variant="secondary">
          <Link href={href('/tasks')}>Go to tasks</Link>
        </Button>
      }
    >
      Whoever runs this shipLua server turns AI on by adding an Anthropic API key to its settings.
      Nobody in the studio can change this from here. Tasks, updates, LiveOps and code reviews work
      without it.
    </ErrorState>
  );
}
