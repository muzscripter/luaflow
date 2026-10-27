import { ChevronsUpDown } from 'lucide-react';
import { EXPERIENCE_NAV } from '@/components/experience/nav';
import { LinesPreview } from '@/components/experience/previews';
import { LogoMark } from '@/components/brand';
import { cn } from '@/lib/cn';

/**
 * A still of the real app frame (a game's own menu and a chart) beside the onboarding form, so
 * people see where they are going. Drawn from the same menu the app uses; no real data.
 */
export function AppPreview() {
  const items = EXPERIENCE_NAV.flatMap((group) => group.items).slice(0, 10);
  return (
    <div
      aria-hidden
      className="pointer-events-none w-[44rem] overflow-hidden rounded-xl bg-bg shadow-[0_24px_64px_rgb(0_0_0/0.55)] hairline select-none"
    >
      <div className="flex h-10 items-center gap-2 border-b border-line px-3 text-xs">
        <LogoMark />
        <span className="ml-3 text-fg-2">Your studio</span>
        <span className="text-fg-4">/</span>
        <span className="flex items-center gap-1 text-fg">
          Your game <ChevronsUpDown className="size-3 text-fg-3" />
        </span>
        <span className="text-fg-4">/</span>
        <span className="text-fg-2">Realtime</span>
      </div>
      <div className="flex">
        <div className="w-44 shrink-0 border-r border-line p-2">
          <ul className="space-y-px">
            {items.map((item) => (
              <li
                key={item.slug || 'home'}
                className={cn(
                  'flex h-7 items-center gap-2 rounded-md px-2 text-xs text-fg-2',
                  item.slug === 'realtime' && 'bg-surface-2 text-fg',
                )}
              >
                <item.icon className="size-3.5 text-fg-3" />
                {item.label}
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 flex-1 space-y-3 p-4">
          <div className="flex gap-1.5 text-2xs">
            <span className="rounded-sm bg-surface-3 px-2 py-1 text-fg">Last 24 hours</span>
            <span className="px-2 py-1 text-fg-3">Last 7 days</span>
            <span className="px-2 py-1 text-fg-3">Last 28 days</span>
          </div>
          <LinesPreview label="Concurrent players" />
          <LinesPreview label="Server frame rate" />
        </div>
      </div>
    </div>
  );
}
