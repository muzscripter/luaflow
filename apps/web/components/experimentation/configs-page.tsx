'use client';

import type { RemoteConfigDto } from '@luaflow/contracts';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton, Tag } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { useConfigs } from '@/lib/experimentation';
import { previewValue, VALUE_TYPE_LABEL } from '@/lib/experimentation-values';
import { FeatureIntro } from './feature-intro';
import { ExpHeader, ExpNav, StatusChip, TableFrame, td, th } from './parts';
import { ConfigPreview } from './previews';

const FILTERS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'ARCHIVED', label: 'Archived' },
] as const;

export function RemoteConfigsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { org, href, can } = useOrg();
  const configs = useConfigs(org.id, projectId);
  const [filter, setFilter] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const create = can('remote_config.publish') ? (
    <Button asChild variant="primary">
      <Link href={href(`/experiences/${projectId}/configs/new`)}>
        <Plus aria-hidden />
        New config
      </Link>
    </Button>
  ) : null;

  return (
    <>
      <ExpHeader
        projectId={projectId}
        title="Remote configs"
        description="Values your game reads at runtime. Change them for everyone or for a segment without publishing a new place version."
        actions={configs.data?.length ? create : null}
      />
      <ExpNav projectId={projectId} current="configs" />
      <PageBody className="space-y-4">
        <QueryState
          query={configs}
          loading={<Skeleton className="h-64 w-full" />}
          notFound="Remote configs aren’t available for this experience yet."
          permission="view remote configs"
        >
          {(items) => {
            if (items.length === 0) {
              return (
                <FeatureIntro
                  title="Welcome to Remote configs"
                  description="Double coins this weekend? A softer first level for mobile players? Change a value from here and live servers pick it up on their next refresh."
                  bullets={[
                    'Each config has a typed default: a number, text, true/false or JSON.',
                    'Rules target a segment, a share of players or a time window; the first match wins.',
                    'Every save is a new version you can roll back to.',
                  ]}
                  preview={<ConfigPreview />}
                  primaryAction={
                    create ?? (
                      <p className="text-xs text-fg-3">
                        Ask a developer, project manager or admin to create configs.
                      </p>
                    )
                  }
                />
              );
            }
            const shown = items.filter((c) => c.status === filter);
            return (
              <>
                <SegmentedTabs tabs={FILTERS} value={filter} onChange={setFilter} label="Status" />
                {shown.length === 0 ? (
                  <EmptyState
                    title={filter === 'ARCHIVED' ? 'No archived configs' : 'No active configs'}
                  >
                    {filter === 'ARCHIVED'
                      ? 'Archived configs show up here.'
                      : 'Every config is archived. Create a new one.'}
                  </EmptyState>
                ) : (
                  <ConfigTable configs={shown} projectId={projectId} />
                )}
              </>
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}

function ConfigTable({ configs, projectId }: { configs: RemoteConfigDto[]; projectId: string }) {
  const { href } = useOrg();
  return (
    <TableFrame label="Remote configs">
      <thead>
        <tr>
          <th className={th}>Key</th>
          <th className={th}>Type</th>
          <th className={th}>Default</th>
          <th className={th}>Active rules</th>
          <th className={th}>Experiment</th>
          <th className={cn(th, 'text-right')}>Version</th>
          <th className={th}>Updated</th>
        </tr>
      </thead>
      <tbody>
        {configs.map((config) => {
          const active = config.rules.filter((r) => r.active).length;
          return (
            <tr key={config.id} className="relative border-t border-line hover:bg-surface-2">
              <td className={cn(td, 'max-w-64')}>
                <Link
                  href={href(`/experiences/${projectId}/configs/${config.id}`)}
                  className="block truncate font-mono text-xs text-fg after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_1px_var(--color-accent)]"
                >
                  {config.key}
                </Link>
                {config.description ? (
                  <span className="mt-0.5 line-clamp-1 block text-xs text-fg-3">
                    {config.description}
                  </span>
                ) : null}
              </td>
              <td className={td}>
                <Tag>{VALUE_TYPE_LABEL[config.valueType]}</Tag>
              </td>
              <td className={cn(td, 'max-w-40 truncate font-mono text-xs text-fg-2')}>
                {previewValue(config.defaultValue, 30)}
              </td>
              <td className={cn(td, 'text-xs text-fg-2 tabular-nums')}>
                {config.rules.length === 0 ? 'None' : `${active} of ${config.rules.length}`}
              </td>
              <td className={td}>
                {config.overriddenBy ? (
                  <StatusChip tone="accent" label="Overridden by experiment" />
                ) : (
                  <span className="text-xs text-fg-3">—</span>
                )}
              </td>
              <td className={cn(td, 'text-right font-mono text-xs')}>v{config.version}</td>
              <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
                {timeAgo(config.updatedAt)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableFrame>
  );
}
