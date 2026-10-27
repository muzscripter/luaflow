'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { useState } from 'react';
import { AskAiButton } from '@/components/ai/ask-button';
import { useOrg } from '@/components/app/org-context';
import { useAiSuggestions } from '@/lib/suggestions';
import { useReleases } from '@/lib/work';
import { AdReadiness } from './ads';
import { AlertWebhook } from './alerts';
import { InsightSection, MetricsOverview } from './metrics';

/**
 * Everything Insights knows about one experience, for its own page: Roblox's numbers with
 * releases marked, questions worth asking now, ad readiness, and the Roblox alert webhook.
 */
export function ExperienceInsights({ project }: { project: ProjectDto }) {
  const { org } = useOrg();
  const [metric, setMetric] = useState<string | null>(null);
  const releases = useReleases(org.id);
  const shipped = (releases.data ?? []).filter(
    (r) => r.releasedAt !== null && (r.projectId === null || r.projectId === project.id),
  );
  return (
    <div className="space-y-12">
      <MetricsOverview
        key={project.id}
        project={project}
        shipped={shipped}
        selected={metric}
        onSelect={setMetric}
      />
      <WorthAsking project={project} />
      <AdReadiness project={project} />
      <AlertWebhook project={project} />
    </div>
  );
}

/** The suggested questions for this experience, each one click from an answer. */
function WorthAsking({ project }: { project: ProjectDto }) {
  const { org, can } = useOrg();
  const suggestions = useAiSuggestions(org.id, project.id, can('analytics.read'));
  const items = (suggestions.data ?? []).filter(
    (s) => s.projectId === null || s.projectId === project.id,
  );
  if (items.length === 0) return null;
  return (
    <InsightSection
      title="Worth asking"
      note="Picked by fixed checks on your data. ShipLua answers only when you ask."
    >
      <ul className="divide-y divide-line overflow-hidden rounded-lg bg-surface hairline">
        {items.map((s) => (
          <li
            key={s.id}
            className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">{s.title}</p>
              <p className="mt-0.5 text-xs text-fg-3">{s.reason}</p>
            </div>
            <AskAiButton
              question={s.prompt}
              projectId={project.id}
              {...(s.releaseId ? { releaseId: s.releaseId } : {})}
            >
              Ask
            </AskAiButton>
          </li>
        ))}
      </ul>
    </InsightSection>
  );
}
