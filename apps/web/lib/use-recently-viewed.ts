'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { useTrailTitle } from '@/components/app/top-bar';
import { listRecent, pushRecent, type RecentEntry } from './recently-viewed';

/**
 * Tracks the current org-relative path for ⌘K. Mount once inside the org shell so every
 * page visit is remembered; the palette reads the same storage.
 */
export function useRecentlyViewedRecorder() {
  const { org, href } = useOrg();
  const pathname = usePathname();
  const prefix = href();
  const trailTitle = useTrailTitle();

  useEffect(() => {
    if (!pathname.startsWith(prefix)) return;
    let relative = pathname.slice(prefix.length);
    if (!relative.startsWith('/')) relative = relative ? `/${relative}` : '';
    if (!relative) return; // skip studio Home
    const label =
      trailTitle?.trim() ||
      relative.split('/').filter(Boolean).at(-1)?.replace(/-/g, ' ') ||
      relative;
    // Wait a tick so PageHeader can publish its title into the trail.
    const timer = window.setTimeout(() => {
      const lateTitle = trailTitle?.trim();
      pushRecent(org.id, relative, lateTitle || label);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [org.id, pathname, prefix, trailTitle]);
}

/** Snapshot of recent entries for the open palette. */
export function useRecentlyViewed(open: boolean): RecentEntry[] {
  const { org } = useOrg();
  const [entries, setEntries] = useState<RecentEntry[]>([]);
  useEffect(() => {
    if (open) setEntries(listRecent(org.id));
  }, [org.id, open]);
  return entries;
}
