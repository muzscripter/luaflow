'use client';

import { DOC_TEMPLATES, type DocTemplate } from '@luaflow/contracts';
import { FileText, Loader2 } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/states';
import { Field, Select } from '@/components/ui/field';
import { Tag } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { DOC_KIND_LABEL, useCreateDoc } from '@/lib/docs';
import { useProjects } from '@/lib/queries';

function NewDoc() {
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const params = useSearchParams();
  const projects = useProjects(org.id);
  const create = useCreateDoc(org.id, csrfToken);
  const [projectId, setProjectId] = useState(params.get('project') ?? '');
  const [picked, setPicked] = useState<string | null>(null);
  const active = (projects.data ?? []).filter((project) => project.status === 'ACTIVE');
  const error = create.error instanceof ApiError ? create.error.body.message : null;

  function start(template: DocTemplate) {
    setPicked(template.key);
    create.mutate(
      {
        kind: template.kind,
        title: template.title,
        body: template.body,
        projectId: projectId || null,
      },
      { onSuccess: (doc) => router.push(href(`/library/docs/${doc.id}`)) },
    );
  }

  const crumbs = [{ label: 'Library', href: href('/ai?tab=library&section=docs') }];
  if (!can('project.notes')) {
    return (
      <>
        <PageHeader title="New doc" crumbs={crumbs} />
        <PageBody>
          <EmptyState title="You can read docs but not write them" icon={FileText}>
            Ask a studio admin to give you the Developer role or higher.
          </EmptyState>
        </PageBody>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="New doc"
        description="Start from a template. Everything in it is yours to change."
        crumbs={crumbs}
      />
      <PageBody className="space-y-4">
        <FormError message={error} />
        <div className="max-w-sm">
          <Field
            label="Experience"
            htmlFor="doc-project"
            hint="Optional. Docs about one game can sit with it."
          >
            <Select
              id="doc-project"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              disabled={projects.isPending}
            >
              <option value="">The whole studio</option>
              {active.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DOC_TEMPLATES.map((template) => (
            <li key={template.key}>
              <button
                type="button"
                onClick={() => start(template)}
                disabled={create.isPending}
                className="flex h-full w-full flex-col items-start gap-2 rounded-lg bg-surface p-4 text-left hairline shadow-panel hover:bg-surface-2 disabled:opacity-60"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-medium text-fg">{template.name}</span>
                  {picked === template.key && create.isPending ? (
                    <Loader2 className="size-4 animate-spin text-fg-3" aria-label="Creating" />
                  ) : (
                    <Tag>{DOC_KIND_LABEL[template.kind]}</Tag>
                  )}
                </span>
                <span className="text-xs text-fg-3">{template.description}</span>
              </button>
            </li>
          ))}
        </ul>
      </PageBody>
    </>
  );
}

export default function NewDocPage() {
  return (
    <Suspense>
      <NewDoc />
    </Suspense>
  );
}
