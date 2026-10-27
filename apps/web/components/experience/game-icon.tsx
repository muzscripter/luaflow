'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { useOrg } from '@/components/app/org-context';
import { useLiveStats } from '@/components/app/game-cards';
import { cn } from '@/lib/cn';

/** The game's Roblox icon when it is linked, otherwise its first letter. */
export function GameIcon({ project, className }: { project: ProjectDto; className?: string }) {
  const { org } = useOrg();
  const live = useLiveStats(org.id);
  const icon = live.data?.items.find((item) => item.projectId === project.id)?.iconUrl;
  if (icon) {
    return <img src={icon} alt="" className={cn('shrink-0 rounded-md hairline', className)} />;
  }
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md bg-surface-3 font-semibold text-fg-2 hairline',
        className,
      )}
    >
      {project.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
