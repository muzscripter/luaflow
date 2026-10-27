import type { OrgRoleDto } from '@luaflow/contracts';

/** Role presets in rank order, with what each one can do in plain words. */
export const ROLES: { role: OrgRoleDto; label: string; description: string }[] = [
  {
    role: 'OWNER',
    label: 'Owner',
    description: 'Everything, including billing and deleting the studio.',
  },
  {
    role: 'ADMIN',
    label: 'Admin',
    description: 'Manage members, experiences, connections and studio settings.',
  },
  {
    role: 'PROJECT_MANAGER',
    label: 'Project manager',
    description: 'Plan releases and events, manage and assign tasks, approve AI proposals.',
  },
  {
    role: 'DEVELOPER',
    label: 'Developer',
    description: 'Work on tasks, run code reviews and triage findings.',
  },
  {
    role: 'ANALYST',
    label: 'Analyst',
    description: 'View everything, read analytics and comment.',
  },
  { role: 'VIEWER', label: 'Viewer', description: 'Read-only access.' },
];

export const roleLabel = (role: OrgRoleDto) => ROLES.find((r) => r.role === role)?.label ?? role;
