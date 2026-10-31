'use client';

import type { AnnouncementDto, AnnouncementLevelDto } from '@luaflow/contracts';
import { AlertTriangle, Info, Megaphone, Wrench, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import {
  ANNOUNCEMENT_LEVEL_LABEL,
  readDismissed,
  useAnnouncements,
  writeDismissed,
} from '@/lib/trust';

const LEVEL_STYLE: Record<AnnouncementLevelDto, { band: string; icon: string }> = {
  NEW: { band: 'border-accent/20 bg-accent/[0.06]', icon: 'text-accent' },
  INFO: { band: 'border-line bg-surface', icon: 'text-fg-3' },
  MAINTENANCE: { band: 'border-status-warn/20 bg-status-warn/[0.06]', icon: 'text-status-warn' },
  INCIDENT: { band: 'border-danger/20 bg-danger/[0.06]', icon: 'text-danger' },
};

const LEVEL_ICON = { NEW: Megaphone, INFO: Info, MAINTENANCE: Wrench, INCIDENT: AlertTriangle };

/**
 * The newest live announcement from the shipLua team, under the top bar. Dismissing hides it on
 * this browser; incidents cannot be dismissed while they are live.
 */
export function AnnouncementBanner() {
  const announcements = useAnnouncements();
  const [dismissed, setDismissed] = useState<string[] | null>(null);
  useEffect(() => setDismissed(readDismissed()), []);
  if (!dismissed) return null;
  const current = (announcements.data ?? []).find(
    (item) => item.level === 'INCIDENT' || !dismissed.includes(item.id),
  );
  if (!current) return null;
  return (
    <Banner
      announcement={current}
      onDismiss={
        current.level === 'INCIDENT'
          ? undefined
          : () => {
              const next = [...dismissed, current.id];
              writeDismissed(next);
              setDismissed(next);
            }
      }
    />
  );
}

export function Banner({
  announcement,
  onDismiss,
}: {
  announcement: AnnouncementDto;
  onDismiss?: (() => void) | undefined;
}) {
  const style = LEVEL_STYLE[announcement.level];
  const Icon = LEVEL_ICON[announcement.level];
  return (
    <div
      role={announcement.level === 'INCIDENT' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 border-b px-4 py-2 text-xs sm:px-6 lg:px-8',
        style.band,
      )}
    >
      <Icon className={cn('mt-0.5 size-3.5 shrink-0', style.icon)} aria-hidden />
      <p className="min-w-0 flex-1 text-fg-2">
        <span className="sr-only">{ANNOUNCEMENT_LEVEL_LABEL[announcement.level]}: </span>
        <span className="font-medium text-fg">{announcement.title}</span> {announcement.body}
        {announcement.linkUrl && announcement.linkLabel ? (
          <>
            {' '}
            <a
              href={announcement.linkUrl}
              className="text-fg underline underline-offset-4 hover:text-fg-2"
              {...(announcement.linkUrl.startsWith('http') ? { rel: 'noopener noreferrer' } : {})}
            >
              {announcement.linkLabel}
            </a>
          </>
        ) : null}
      </p>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="-m-1 rounded-md p-1 text-fg-3 hover:bg-surface-2 hover:text-fg"
        >
          <X className="size-3.5" aria-hidden />
          <span className="sr-only">Dismiss announcement</span>
        </button>
      ) : null}
    </div>
  );
}
