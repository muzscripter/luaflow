import {
  QueryClient,
  type DefaultError,
  type DefaultedQueryObserverOptions,
  type QueryKey,
  type QueryObserverOptions,
} from '@tanstack/react-query';

/**
 * A QueryClient that can hold back one studio's queries. While an owner or admin has not met the
 * two-step gate, every studio request fails with `mfa_required`, so queries whose key names that
 * studio stay idle instead of sending a burst of 403s. The API still enforces the gate.
 */
export class GatedQueryClient extends QueryClient {
  private pausedOrgId: string | null = null;

  /** Call during render, before children mount, so their first fetch already sees it. */
  setPausedOrg(orgId: string | null): void {
    if (orgId === this.pausedOrgId) return;
    const released = this.pausedOrgId;
    this.pausedOrgId = orgId;
    if (released) {
      // Gate met: mounted queries for that studio fetch now (after this render finishes).
      setTimeout(() => {
        void this.refetchQueries({
          type: 'active',
          predicate: (query) => keyNames(query.queryKey, released),
        });
      }, 0);
    }
  }

  override defaultQueryOptions<
    TQueryFnData = unknown,
    TError = DefaultError,
    TData = TQueryFnData,
    TQueryData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = never,
  >(
    options:
      | QueryObserverOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey, TPageParam>
      | DefaultedQueryObserverOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey>,
  ): DefaultedQueryObserverOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey> {
    const defaulted = super.defaultQueryOptions(options);
    // Already wrapped on the way in; wrapping again would only nest the same check.
    if (defaulted === options) return defaulted;
    const own = defaulted.enabled;
    if (own === false) return defaulted;
    return {
      ...defaulted,
      enabled: (query) => {
        const paused = this.pausedOrgId;
        if (paused && keyNames(query.queryKey, paused)) return false;
        return typeof own === 'function' ? own(query) : true;
      },
    };
  }
}

export function keyNames(key: QueryKey, orgId: string): boolean {
  return key.some((part) => part === orgId);
}
