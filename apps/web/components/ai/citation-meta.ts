import type { CitedSourceDto } from '@luaflow/contracts';

export const KIND_LABEL: Record<string, string> = {
  task: 'Task',
  release: 'Update',
  event: 'LiveOps event',
  finding: 'Code review finding',
  experience: 'Experience',
  metric: 'Metric',
  teammate: 'Teammate',
  member: 'Teammate',
  playbook: 'Playbook idea',
  doc: 'Doc',
} satisfies Record<CitedSourceDto['kind'] | 'teammate' | 'member', string>;

/** Where a cited record opens. Targets come from shipLua's own records, never from model text. */
export function sourceHref(
  source: CitedSourceDto,
  href: (path?: string) => string,
): string | undefined {
  const t = source.target;
  const str = (value: unknown) => (typeof value === 'string' ? encodeURIComponent(value) : null);
  switch (source.kind) {
    case 'task':
      return typeof t.number === 'number' ? href(`/tasks?task=${t.number}`) : undefined;
    case 'release':
      return str(t.id) ? href(`/updates/${str(t.id)}`) : undefined;
    case 'event':
      return str(t.id) ? href(`/liveops/${str(t.id)}`) : undefined;
    case 'finding':
      return str(t.projectId) ? href(`/experiences/${str(t.projectId)}/reviews`) : undefined;
    case 'experience':
      return str(t.id) ? href(`/experiences/${str(t.id)}`) : undefined;
    case 'metric': {
      const project = str(t.projectId);
      const metric = str(t.metric);
      return project
        ? href(`/experiences/${project}${metric ? `?metric=${metric}` : ''}`)
        : undefined;
    }
    case 'doc':
      return str(t.id) ? href(`/library/docs/${str(t.id)}`) : undefined;
    case 'playbook':
      return undefined;
  }
}
