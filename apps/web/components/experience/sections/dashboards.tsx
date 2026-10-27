'use client';

import { ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { useExperience } from '../experience-context';
import { TilesPreview } from '../previews';
import { SectionPage } from '../section';

const PREDEFINED = [
  { slug: '', label: 'Overview', note: 'Players, retention and revenue at a glance' },
  { slug: 'engagement', label: 'Engagement', note: 'Retention, session length and stickiness' },
  { slug: 'monetization', label: 'Monetization', note: 'Revenue, payers and store items' },
  { slug: 'health', label: 'Health', note: 'Crashes, memory and frame rate' },
  { slug: 'realtime', label: 'Realtime', note: 'The last 24 hours' },
] as const;

export function DashboardsPage() {
  const { href } = useExperience();
  return (
    <SectionPage
      title="Dashboards"
      actions={
        <Button variant="primary" disabled>
          <Plus aria-hidden />
          Create
        </Button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Panel title="Predefined" bodyClassName="p-1">
          <ul>
            {PREDEFINED.map((item) => (
              <li key={item.label}>
                <Link
                  href={href(item.slug)}
                  className="group flex items-center gap-3 rounded-md px-3 py-2.5 hover:bg-surface-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-fg">{item.label}</span>
                    <span className="block truncate text-xs text-fg-3">{item.note}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 text-fg-4 group-hover:text-fg-2" />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Custom">
          <div className="mx-auto flex max-w-xs flex-col items-center py-8 text-center">
            <div className="w-48">
              <TilesPreview />
            </div>
            <h2 className="mt-5 text-sm font-medium text-fg">Build your own dashboard</h2>
            <p className="mt-1.5 text-sm leading-6 text-fg-3">
              Pin the charts you check every day in one place. Custom dashboards are coming soon.
            </p>
          </div>
        </Panel>
      </div>
    </SectionPage>
  );
}
