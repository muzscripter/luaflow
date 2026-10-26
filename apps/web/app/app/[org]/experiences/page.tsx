'use client';

import type { ProjectDto } from '@luaflow/contracts';
import Link from 'next/link';
import { NewExperienceDialog } from '@/components/app/new-experience';
import { NoExperiences } from '@/components/app/no-experiences';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { SEVERITIES, SeverityMeter, severityLabel } from '@/components/ui/severity';
import { timeAgo } from '@/lib/format';
import { useProjects } from '@/lib/queries';

export default function ExperiencesPage() {
  const { org } = useOrg();
  const projects = useProjects(org.id);
  return (
    <>
      <PageHeader
        title="Experiences"
        description="Each experience keeps its own audit history and findings."
        actions={<NewExperienceDialog />}
      />
      <PageBody>
        <QueryState query={projects}>
          {(items) =>
            items.length === 0 ? <NoExperiences /> : <ExperienceTable projects={items} />
          }
        </QueryState>
      </PageBody>
    </>
  );
}

function ExperienceTable({ projects }: { projects: ProjectDto[] }) {
  const { href } = useOrg();
  return (
    <div className="overflow-hidden rounded-lg bg-surface hairline">
      <table className="w-full text-sm">
        <thead className="border-b border-line text-left">
          <tr className="font-mono text-2xs tracking-[0.1em] text-fg-3 uppercase">
            <th className="px-4 py-2.5 font-medium">Experience</th>
            <th className="hidden px-4 py-2.5 font-medium md:table-cell">Open findings</th>
            <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Last audit</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {projects.map((project) => {
            const open = SEVERITIES.reduce((sum, s) => sum + project.openFindings[s], 0);
            const worst = SEVERITIES.find((s) => project.openFindings[s] > 0);
            return (
              <tr key={project.id} className="group relative transition-colors hover:bg-surface-2">
                <td className="px-4 py-3">
                  <Link
                    href={href(`/experiences/${project.id}`)}
                    className="font-medium text-fg after:absolute after:inset-0 focus-visible:outline-none"
                  >
                    {project.name}
                  </Link>
                  <p className="mt-0.5 font-mono text-2xs text-fg-3">
                    {project.robloxUniverseId
                      ? `universe ${project.robloxUniverseId}`
                      : 'No universe linked'}
                  </p>
                </td>
                <td className="hidden w-72 px-4 py-3 md:table-cell">
                  {project.lastAudit ? (
                    <div className="flex items-center gap-3">
                      <span className="w-8 text-right font-display text-base font-semibold tabular-nums">
                        {open}
                      </span>
                      <div className="flex-1">
                        <SeverityMeter counts={project.openFindings} />
                        <p className="mt-1 text-2xs text-fg-3">
                          {worst
                            ? `${project.openFindings[worst]} ${severityLabel(worst).toLowerCase()}`
                            : 'All clear'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-fg-3">Not audited</span>
                  )}
                </td>
                <td className="hidden px-4 py-3 text-xs text-fg-2 sm:table-cell">
                  {project.lastAudit?.finishedAt ? timeAgo(project.lastAudit.finishedAt) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
