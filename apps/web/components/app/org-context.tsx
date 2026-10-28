'use client';

import type { OrgDto, OrgRoleDto } from '@luaflow/contracts';
import { roleCan, type Action } from '@luaflow/policy';
import { createContext, useContext, type ReactNode } from 'react';

interface OrgContextValue {
  org: OrgDto;
  role: OrgRoleDto;
  csrfToken: string;
  /** For showing or hiding controls only. The API makes every real decision. */
  can: (action: Action) => boolean;
  href: (path?: string) => string;
}

const OrgContext = createContext<OrgContextValue | null>(null);

export function OrgProvider({
  org,
  role,
  csrfToken,
  children,
}: {
  org: OrgDto;
  role: OrgRoleDto;
  csrfToken: string;
  children: ReactNode;
}) {
  const value: OrgContextValue = {
    org,
    role,
    csrfToken,
    can: (action) => roleCan(role, action),
    href: (path = '') => `/app/${org.slug}${path}`,
  };
  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg(): OrgContextValue {
  const value = useContext(OrgContext);
  if (!value) {
    throw new Error('useOrg must be used inside an org layout');
  }
  return value;
}

/** Null outside an org layout (site, auth, and the root providers around Toaster). */
export function useOrgOptional(): OrgContextValue | null {
  return useContext(OrgContext);
}
