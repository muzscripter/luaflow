'use client';

import type { UpdateTimingDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

/** When this game's players are on, and the next good moment to ship. */
export function useUpdateTiming(orgId: string, projectId: string, enabled = true) {
  return useQuery({
    queryKey: ['orgs', orgId, 'analytics', projectId, 'update-timing'] as const,
    queryFn: () =>
      apiFetch<UpdateTimingDto>(`/orgs/${orgId}/projects/${projectId}/analytics/update-timing`),
    enabled,
    staleTime: 10 * 60_000,
  });
}

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WEEKDAY_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** "Saturday 18:00 UTC". */
export const utcSlot = (weekday: number, hour: number) =>
  `${WEEKDAY_LONG[weekday] ?? ''} ${String(hour).padStart(2, '0')}:00 UTC`;

/** What a member's own agent runs, with Roblox Studio MCP and shipLua MCP both connected. */
export const agentUpdatePrompt = (projectId: string) =>
  `Use the plan_next_update prompt from the shipLua MCP for projectId ${projectId}. If your app does not show MCP prompts: read the place I have open in Studio with the Roblox Studio MCP (read-only), then with shipLua call get_game_metrics, get_player_feedback, get_playbook_check, list_releases, list_events and get_update_timing, and propose the next update with draft_update_plan. I will accept it in shipLua.`;
