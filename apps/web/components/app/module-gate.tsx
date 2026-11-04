'use client';

import { Blocks } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { EmptyState, LoadingRegion } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { moduleBackPath, moduleForAppPath } from '@/lib/module-route';
import { moduleGateView } from '@/lib/module-gate-state';
import { useStudioModules } from '@/lib/modules';

/**
 * Keeps the pages of a turned-off module closed, not only hidden from the menus. The page is not
 * rendered at all, so it fetches nothing. If the module list cannot be loaded, or is held back until
 * the two-step gate is met, the page opens, as the menus do.
 */
export function ModuleGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const module = moduleForAppPath(pathname);
  const { org, href, can } = useOrg();
  const modules = useStudioModules(org.id);
  if (!module) return children;
  const view = moduleGateView(modules, module.id);
  if (view === 'loading') {
    return (
      <PageBody>
        <LoadingRegion>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-4 h-40 w-full" />
        </LoadingRegion>
      </PageBody>
    );
  }
  if (view === 'open') return children;
  const canEdit = can('org.update');
  const back = moduleBackPath(pathname);
  return (
    <PageBody>
      <EmptyState
        icon={Blocks}
        title={`${module.name} is turned off for this studio`}
        action={
          canEdit ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={href('/modules')}>Turn it on in Modules</Link>
            </Button>
          ) : (
            <Button asChild variant="secondary" size="sm">
              <Link href={href(back.path)}>{back.label}</Link>
            </Button>
          )
        }
      >
        {canEdit
          ? 'Nothing was deleted. Turn it back on and everything returns.'
          : 'An owner or admin can turn it on in Modules.'}
      </EmptyState>
    </PageBody>
  );
}
