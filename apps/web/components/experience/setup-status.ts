'use client';

import { useOrg } from '@/components/app/org-context';
import { useStudioTokens } from '@/components/app/add-from-studio';
import { useExperience } from './experience-context';
import { useAnalyticsRow } from './section';

/** What is set up for this game: the steps Game home walks through and Integration lists. */
export function useSetupStatus() {
  const { org, can } = useOrg();
  const { project } = useExperience();
  const analytics = useAnalyticsRow();
  const tokens = useStudioTokens(org.id);
  const studio = can('studio.read')
    ? (tokens.data ?? []).filter((token) => token.project.id === project.id)
    : [];
  return {
    analytics,
    universeLinked: project.robloxUniverseId !== null,
    studio,
    studioConnected: studio.length > 0,
    reviewed: project.lastAudit !== null,
    pending: analytics.pending || (can('studio.read') && tokens.isPending && !tokens.isError),
  };
}
