'use client';

import { Info } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { useProject } from '@/lib/queries';

/**
 * Frame for every analytics page of one experience: breadcrumb back to the experience, a calm
 * title with an info button that reveals what the page measures, optional secondary tabs, then
 * the page body.
 */
export function AnalyticsPageShell({
  projectId,
  title,
  info,
  actions,
  tabs,
  children,
}: {
  projectId: string;
  title: string;
  /** What this page measures and where the numbers come from. */
  info: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
  children: ReactNode;
}) {
  const { org, href } = useOrg();
  const project = useProject(org.id, projectId);
  const [open, setOpen] = useState(false);
  const infoId = useId();
  return (
    <>
      <PageHeader
        crumbs={[
          { label: 'Experiences', href: href('/experiences') },
          {
            label: project.data?.name ?? 'Experience',
            href: href(`/experiences/${projectId}`),
          },
        ]}
        title={
          <span className="inline-flex items-center gap-1.5">
            {title}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={open ? infoId : undefined}
              aria-label={`About ${title}`}
              className="rounded-md p-1 text-fg-3 hover:bg-surface-2 hover:text-fg"
            >
              <Info aria-hidden className="size-4" />
            </button>
          </span>
        }
        description={
          open ? (
            <span id={infoId} className="block">
              {info}
            </span>
          ) : undefined
        }
        actions={actions}
      />
      {tabs}
      <PageBody className="space-y-6">{children}</PageBody>
    </>
  );
}
