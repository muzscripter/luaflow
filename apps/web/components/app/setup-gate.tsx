'use client';

import { useOrgOptional } from '@/components/app/org-context';
import { useMe } from '@/lib/queries';
import { OPEN_GATE, setupGateFor, type SetupGate } from '@/lib/setup-gate';

/** The two-step gate for the current studio; open outside an org layout. */
export function useSetupGate(): SetupGate {
  const me = useMe();
  const org = useOrgOptional();
  return org ? setupGateFor(me.data, org.role) : OPEN_GATE;
}
