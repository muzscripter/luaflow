import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { ApiError } from './api';

/** The API refused because the studio turned this module off (someone else may just have). */
export function isModuleDisabledError(error: unknown): boolean {
  return error instanceof ApiError && error.body.code === 'module_disabled';
}

/** `moduleKeys.list(orgId)`: `['orgs', orgId, 'modules']`. */
function isModuleListKey(key: QueryKey): boolean {
  return key.length === 3 && key[0] === 'orgs' && key[2] === 'modules';
}

/**
 * On a `module_disabled` answer, reload the module list so the ModuleGate closes the page with
 * its turned-off state, even when the list this browser holds still says the module is on.
 */
export function refreshModulesOnDisabled(client: QueryClient, error: unknown): void {
  if (!isModuleDisabledError(error)) return;
  void client.invalidateQueries({ predicate: (query) => isModuleListKey(query.queryKey) });
}
