import type { JobRole, StartWith } from '@luaflow/contracts';

export const JOB_ROLE_LABEL: Record<JobRole, string> = {
  developer: 'Game developer or engineer',
  designer: 'Game designer',
  analyst: 'Data analyst',
  marketing: 'Marketing or user acquisition',
  publishing: 'Publishing or producer',
  founder: 'Founder or studio owner',
  other: 'Other',
};

export const START_WITH_LABEL: Record<StartWith, string> = {
  analytics: 'Game analytics and health',
  code: 'Code reviews and the Studio plugin',
  liveops: 'LiveOps events and releases',
  agent: 'The AI agent and MCP',
};

/** Where "Where would you like to start?" lands once a studio exists. */
export function startPath(startWith: string | null): string {
  switch (startWith) {
    case 'code':
      return '/settings?tab=studio';
    case 'liveops':
      return '/liveops';
    case 'agent':
      return '/ai';
    default:
      return '';
  }
}

/** Splits a stored display name back into the first and last name fields. */
export function splitName(displayName: string): { first: string; last: string } {
  const [first = '', ...rest] = displayName.trim().split(/\s+/);
  return { first, last: rest.join(' ') };
}
