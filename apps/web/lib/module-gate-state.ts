import type { StudioModuleStateDto } from '@luaflow/contracts';

export type ModuleGateView = 'loading' | 'open' | 'closed';

/**
 * What the module gate shows. While the list loads, a spinner; if it cannot load, or its query is
 * held back (idle: the two-step gate), the page opens so its own state, such as the MFA prompt,
 * shows instead of a spinner that never ends.
 */
export function moduleGateView(
  modules: {
    isPending: boolean;
    fetchStatus: 'fetching' | 'paused' | 'idle';
    data?: StudioModuleStateDto[] | undefined;
  },
  moduleId: string,
): ModuleGateView {
  if (modules.isPending) return modules.fetchStatus === 'idle' ? 'open' : 'loading';
  const enabled = modules.data?.find((m) => m.id === moduleId)?.enabled ?? true;
  return enabled ? 'open' : 'closed';
}
