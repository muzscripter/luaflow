'use client';

import type { FindingDto, FindingStatusDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ListPlus, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { DropdownMenu } from 'radix-ui';
import { useState } from 'react';
import { CodeBlock } from '@/components/ui/code-block';
import { Button } from '@/components/ui/button';
import { Tag } from '@/components/ui/misc';
import { SeverityBadge } from '@/components/ui/severity';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { taskPrefix, useWorkMutations } from '@/lib/work';
import { useOrg } from './org-context';

export const STATUS_LABEL: Record<FindingStatusDto, string> = {
  OPEN: 'Open',
  ACKNOWLEDGED: 'Acknowledged',
  RESOLVED: 'Resolved',
  FALSE_POSITIVE: 'False positive',
  ACCEPTED_RISK: 'Accepted risk',
};

const STATUS_HELP: Partial<Record<FindingStatusDto, string>> = {
  OPEN: 'Needs attention.',
  ACKNOWLEDGED: 'Someone is working on it.',
  FALSE_POSITIVE: 'The rule is wrong for this code. Stays dismissed on later reviews.',
  ACCEPTED_RISK: 'Known and accepted. Stays dismissed on later reviews.',
};

export function StatusPill({ status }: { status: FindingStatusDto }) {
  const tone: Record<FindingStatusDto, string> = {
    OPEN: 'text-fg',
    ACKNOWLEDGED: 'text-sev-low',
    RESOLVED: 'text-ok',
    FALSE_POSITIVE: 'text-fg-3',
    ACCEPTED_RISK: 'text-warn',
  };
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', tone[status])}>
      <span
        aria-hidden
        className={cn(
          'size-1.5 rounded-full',
          status === 'OPEN' ? 'bg-fg' : status === 'RESOLVED' ? 'bg-ok' : 'bg-current',
        )}
      />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function FindingDetail({
  finding,
  onChange,
}: {
  finding: FindingDto;
  onChange?: (updated: FindingDto) => void;
}) {
  const excerpt = finding.evidence?.excerpt?.split('\n') ?? null;
  return (
    <article className="min-w-0" aria-labelledby={`finding-${finding.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={finding.severity} />
        <Tag>{finding.confidence.toLowerCase()} confidence</Tag>
        <Tag className="capitalize">{finding.category}</Tag>
      </div>
      <h2 id={`finding-${finding.id}`} className="mt-3 text-lg font-medium tracking-tight text-fg">
        {finding.title}
      </h2>
      <p className="mt-1 font-mono text-2xs text-fg-3">
        {finding.ruleId}@{finding.ruleVersion}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <TriageMenu finding={finding} {...(onChange ? { onChange } : {})} />
        <TaskButton finding={finding} />
        <span className="text-xs text-fg-3" title={formatDateTime(finding.firstSeenAt)}>
          First seen {timeAgo(finding.firstSeenAt)}
        </span>
      </div>

      <Section title="What we found">
        <p>{finding.description}</p>
      </Section>
      <Section title="Why it matters">
        <p>{finding.impact}</p>
      </Section>

      {finding.scriptPath || excerpt ? (
        <Section title="Where">
          {excerpt ? (
            <CodeBlock
              lines={excerpt}
              startLine={finding.evidence?.lineStart ?? 1}
              highlight={finding.line}
              label={`${finding.scriptPath ?? finding.evidence?.subject ?? ''}${finding.line ? `:${finding.line}` : ''}`}
            />
          ) : (
            <p className="font-mono text-xs text-fg">{finding.scriptPath}</p>
          )}
        </Section>
      ) : null}

      <Section title="Proposed fix">
        <div className="rounded-md bg-bg-subtle hairline p-4">
          <p className="text-sm text-fg">{finding.recommendation.summary}</p>
          {finding.recommendation.steps.length > 0 ? (
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-fg-2 marker:text-fg-3">
              {finding.recommendation.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : null}
        </div>
        {finding.recommendation.example ? (
          <CodeBlock
            className="mt-3"
            label="Example · review before applying"
            lines={finding.recommendation.example.split('\n')}
          />
        ) : null}
      </Section>
    </article>
  );
}

/** Turns the finding into a task once; later clicks open the same task. */
function TaskButton({ finding }: { finding: FindingDto }) {
  const { org, csrfToken, can, href } = useOrg();
  const { projectId } = useParams<{ projectId?: string }>();
  const { taskFromFinding } = useWorkMutations(org.id, csrfToken);
  const [error, setError] = useState<string | null>(null);
  if (!projectId || !can('task.write')) return null;
  const made = taskFromFinding.data?.task;
  if (made && taskFromFinding.variables?.findingId === finding.id) {
    return (
      <Button asChild size="sm" variant="ghost">
        <Link href={href(`/tasks?task=${made.number}`)}>
          <Check aria-hidden />
          {taskFromFinding.data?.created ? 'Task created' : 'Task exists'}: {taskPrefix(org.slug)}-
          {made.number}
        </Link>
      </Button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        size="sm"
        disabled={taskFromFinding.isPending}
        onClick={() => {
          setError(null);
          taskFromFinding.mutate(
            { projectId, findingId: finding.id },
            {
              onError: (caught) =>
                setError(
                  caught instanceof ApiError ? caught.body.message : 'Could not create the task.',
                ),
            },
          );
        }}
      >
        {taskFromFinding.isPending ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : (
          <ListPlus aria-hidden />
        )}
        Create task
      </Button>
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2 text-2xs font-medium text-fg-3">{title}</h3>
      <div className="text-sm leading-6 text-fg-2">{children}</div>
    </section>
  );
}

function TriageMenu({
  finding,
  onChange,
}: {
  finding: FindingDto;
  onChange?: (updated: FindingDto) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (toStatus: FindingStatusDto) =>
      apiFetch<{ finding: FindingDto }>(`/orgs/${org.id}/findings/${finding.id}/transitions`, {
        method: 'POST',
        body: { toStatus },
        csrfToken,
      }),
    onSuccess: async ({ finding: updated }) => {
      setError(null);
      onChange?.(updated);
      await queryClient.invalidateQueries({ queryKey: ['orgs', org.id, 'projects'] });
    },
    onError: (caught) =>
      setError(caught instanceof ApiError ? caught.body.message : 'Could not update the finding.'),
  });

  if (!can('finding.transition') || finding.status === 'RESOLVED') {
    return <StatusPill status={finding.status} />;
  }

  const options: FindingStatusDto[] = ['OPEN', 'ACKNOWLEDGED', 'FALSE_POSITIVE', 'ACCEPTED_RISK'];
  return (
    <div className="flex items-center gap-2">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          disabled={mutation.isPending}
          className="inline-flex h-7 items-center gap-2 rounded-md bg-surface-3 px-2.5 text-xs hairline hover:bg-[#22252a] disabled:opacity-60"
        >
          {mutation.isPending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
          <StatusPill status={finding.status} />
          <ChevronDown className="size-3 text-fg-3" aria-hidden />
          <span className="sr-only">Change status</span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={6}
            className="z-50 w-72 rounded-md bg-surface-2 p-1 shadow-[0_12px_32px_rgb(0_0_0/0.5)] hairline"
          >
            {options.map((status) => (
              <DropdownMenu.Item
                key={status}
                disabled={status === finding.status}
                onSelect={() => mutation.mutate(status)}
                className="flex cursor-default gap-2 rounded-sm px-2 py-1.5 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-3"
              >
                <Check
                  className={cn(
                    'mt-0.5 size-3.5 shrink-0 text-fg-2',
                    status !== finding.status && 'invisible',
                  )}
                  aria-hidden
                />
                <span>
                  <span className="block text-sm text-fg">{STATUS_LABEL[status]}</span>
                  <span className="block text-xs text-fg-3">{STATUS_HELP[status]}</span>
                </span>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}
