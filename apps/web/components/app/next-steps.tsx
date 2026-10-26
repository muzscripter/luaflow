'use client';

import type {
  AssistantRunDto,
  FeedbackItemDto,
  GameProfileDto,
  ProjectDto,
} from '@luaflow/contracts';
import { useQueries } from '@tanstack/react-query';
import {
  ArrowRight,
  ClipboardList,
  Inbox,
  Map as MapIcon,
  MessagesSquare,
  ShieldAlert,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { LoadingState } from '@/components/states';
import { Panel } from '@/components/ui/misc';
import { apiFetch } from '@/lib/api';
import { stepsFor, type StepKind } from '@/lib/next-steps';
import { keys } from '@/lib/queries';

const ICONS: Record<StepKind, LucideIcon> = {
  urgent: ShieldAlert,
  audit: Upload,
  profile: ClipboardList,
  feedback: Inbox,
  themes: MessagesSquare,
  plan: MapIcon,
};

const MAX_PROJECTS = 6;
const MAX_STEPS = 5;

export function NextSteps({ projects }: { projects: ProjectDto[] }) {
  const { org, href } = useOrg();
  const subset = projects.slice(0, MAX_PROJECTS);
  const profiles = useQueries({
    queries: subset.map((p) => ({
      queryKey: keys.profile(org.id, p.id),
      queryFn: async () =>
        (await apiFetch<{ profile: GameProfileDto }>(`/orgs/${org.id}/projects/${p.id}/profile`))
          .profile,
    })),
  });
  const feedback = useQueries({
    queries: subset.map((p) => ({
      queryKey: keys.feedback(org.id, p.id),
      queryFn: () =>
        apiFetch<{ items: FeedbackItemDto[]; total: number }>(
          `/orgs/${org.id}/projects/${p.id}/feedback`,
        ),
    })),
  });
  const runs = useQueries({
    queries: subset.map((p) => ({
      queryKey: keys.assistantRuns(org.id, p.id),
      queryFn: async () =>
        (
          await apiFetch<{ items: AssistantRunDto[] }>(
            `/orgs/${org.id}/projects/${p.id}/assistant/runs`,
          )
        ).items,
    })),
  });
  const loading = [...profiles, ...feedback, ...runs].some((q) => q.isPending);
  const steps = subset
    .flatMap((project, index) =>
      stepsFor(project, profiles[index]?.data, feedback[index]?.data, runs[index]?.data, href()),
    )
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_STEPS);

  return (
    <Panel
      title="Today"
      description="What would help your games most right now."
      bodyClassName="p-0"
    >
      {loading ? (
        <LoadingState />
      ) : steps.length === 0 ? (
        <p className="px-4 py-6 text-sm text-fg-3">
          Nothing needs you right now. New feedback, findings and planned updates will show up here.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {steps.map(({ key, kind, title, detail, href: to }) => {
            const Icon = ICONS[kind];
            return (
              <li key={key}>
                <Link
                  href={to}
                  className="group flex items-center gap-3 px-4 py-3 hover:bg-surface-2"
                >
                  <Icon className="size-4 shrink-0 text-signal" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-fg">{title}</span>
                    <span className="block text-xs text-fg-3">{detail}</span>
                  </span>
                  <ArrowRight
                    className="size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
