'use client';

import { Info } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { PageBody, PageHeader } from '@/components/app/page-header';

/**
 * Frame for every analytics page of one experience (the game's sidebar says which): a calm
 * title with an info button that reveals what the page measures, optional secondary tabs, then
 * the page body.
 */
export function AnalyticsPageShell({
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
  const [open, setOpen] = useState(false);
  const infoId = useId();
  return (
    <>
      <PageHeader
        width="wide"
        title={
          <span className="inline-flex items-center gap-1.5">
            {title}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={open ? infoId : undefined}
              aria-label={`About ${title}`}
              className="size-6 text-fg-3"
            >
              <Info aria-hidden />
            </Button>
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
      <PageBody width="wide" className="space-y-6">
        {children}
      </PageBody>
    </>
  );
}
