'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { Image as ImageIcon } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { useLiveStats } from '@/components/app/game-cards';
import { cn } from '@/lib/cn';

/**
 * The game's Roblox icon when it is linked, otherwise a plain placeholder like Roblox's own
 * (a grey tile with an image glyph); the name is always written beside it.
 */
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
        'flex shrink-0 items-center justify-center rounded-md bg-surface-3 text-fg-4 hairline',
        className,
      )}
    >
      <ImageIcon className="size-[55%]" strokeWidth={1.75} />
    </span>
  );
}
