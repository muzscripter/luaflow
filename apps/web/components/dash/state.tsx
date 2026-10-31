import { AlertTriangle, Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { InlineEmpty, Unavailable } from './empty';
import { LoadingRegion } from '@/components/states/loading-region';
import { Skeleton } from './skeleton';

/**
 * The honest state of any data view. `unavailable` means the source cannot answer (not
 * connected, no permission, Roblox has no such metric); `empty` means it answered with nothing.
 */
export type DashState = 'loading' | 'empty' | 'unavailable' | 'error' | 'ready';

/** Props every data component accepts so callers can show non-ready states in place. */
export interface DataStateProps {
  state?: DashState;
  /** One line for the empty, unavailable or error state. */
  stateTitle?: string;
  /** A second line: why, or what will fill it. For `unavailable` this is the reason. */
  stateDetail?: ReactNode;
  /** A button or link shown with the non-ready state, e.g. Retry or Connect. */
  stateAction?: ReactNode;
}

const TITLES: Record<Exclude<DashState, 'ready' | 'loading'>, string> = {
  empty: 'No data yet',
  unavailable: 'Not available',
  error: 'Could not load this',
};

/**
 * Renders the non-ready state in a box of `height` (so layout does not jump when data arrives),
 * or the children when ready.
 */
export function DataState({
  state = 'ready',
  stateTitle,
  stateDetail,
  stateAction,
  height,
  children,
}: DataStateProps & { height?: number | string; children: ReactNode }) {
  if (state === 'ready') {
    return <>{children}</>;
  }
  if (state === 'loading') {
    return (
      <LoadingRegion style={{ height }} className="flex">
        <Skeleton className="h-full min-h-8 w-full" />
      </LoadingRegion>
    );
  }
  const title = stateTitle ?? TITLES[state];
  return (
    <div style={{ minHeight: height }} className="flex items-center">
      {state === 'unavailable' ? (
        <Unavailable title={title} reason={stateDetail} action={stateAction} />
      ) : (
        <InlineEmpty
          icon={state === 'error' ? AlertTriangle : Inbox}
          tone={state === 'error' ? 'danger' : 'neutral'}
          title={title}
          detail={stateDetail}
          action={stateAction}
        />
      )}
    </div>
  );
}
