'use client';

import type { FirstMinutesQuery, FirstMinutesResultDto } from '@luaflow/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

export function useFirstMinutes(
  orgId: string,
  projectId: string,
  csrfToken: string,
  query: FirstMinutesQuery,
  enabled = true,
) {
  return useQuery({
    queryKey: ['orgs', orgId, 'projects', projectId, 'first-minutes', query.from, query.to],
    queryFn: () =>
      apiFetch<FirstMinutesResultDto>(
        `/orgs/${orgId}/projects/${projectId}/analytics/first-minutes`,
        { method: 'POST', body: query, csrfToken },
      ),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/**
 * The 3-5 events worth adding when a game tracks too little to read its first 10 minutes. Each
 * is copy-paste Luau for the shipLua SDK, named so the path reads in plain words.
 */
export const STARTER_EVENTS: { title: string; why: string; code: string }[] = [
  {
    title: 'Tutorial started and finished',
    why: 'Shows how many new players finish the tutorial and where the rest stop.',
    code: `ShipLua:TrackProgression(player, "Start", "Tutorial")
-- when the last tutorial step is done:
ShipLua:TrackProgression(player, "Complete", "Tutorial")`,
  },
  {
    title: 'First round or first level',
    why: 'The moment the game itself starts: the biggest drop usually sits just before it.',
    code: `ShipLua:TrackProgression(player, "Start", "Round")
ShipLua:TrackProgression(player, "Complete", "Round", nil, nil, score)`,
  },
  {
    title: 'First reward',
    why: 'Tells you whether new players earn something early enough to stay.',
    code: `ShipLua:TrackResource(player, "Source", "Coins", amount, "Reward", "FirstWin")`,
  },
  {
    title: 'Shop opened',
    why: 'Separates "never saw the shop" from "saw it and did not buy".',
    code: `ShipLua:TrackDesign(player, "Shop:Opened")`,
  },
  {
    title: 'Key menu or mode picked',
    why: 'Shows which mode new players choose first, so you know what to polish.',
    code: `ShipLua:TrackDesign(player, "Mode:Picked:" .. modeName)`,
  },
];
