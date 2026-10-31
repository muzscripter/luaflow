'use client';

import { DOC_BODY_MAX, DOC_KINDS, type DocDto, type DocKind } from '@luaflow/contracts';
import { Archive, Loader2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { DocLinks } from '@/components/library/doc-links';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Panel, Skeleton, Tag } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { DOC_KIND_LABEL, useArchiveDoc, useDoc, useUpdateDoc } from '@/lib/docs';
import { timeAgo } from '@/lib/format';
import { useEvents } from '@/lib/liveops';
import { useProjects } from '@/lib/queries';
import { useReleases } from '@/lib/work';
import { useConfirm } from '@/components/ui/confirm-dialog';

export default function DocPage() {
  const { docId } = useParams<{ docId: string }>();
  const { org, href } = useOrg();
  const doc = useDoc(org.id, docId);
  const crumbs = [{ label: 'Library', href: href('/ai?tab=library&section=docs') }];
  return (
    <QueryState
      query={doc}
      loading={
        <>
          <PageHeader title="Doc" crumbs={crumbs} />
          <PageBody>
            <Skeleton className="h-96 w-full" />
          </PageBody>
        </>
      }
    >
      {(data) => (data.canEdit ? <DocEditor key={data.id} doc={data} /> : <DocReader doc={data} />)}
    </QueryState>
  );
}

function meta(doc: DocDto) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
      <Tag>{DOC_KIND_LABEL[doc.kind]}</Tag>
      {doc.project ? <span>{doc.project.name}</span> : null}
      <span>
        Edited {timeAgo(doc.updatedAt)}
        {doc.updatedBy ? ` by ${doc.updatedBy}` : ''}
      </span>
    </span>
  );
}

/** Members who can't edit see the doc as plain text. Nothing in it is rendered as HTML. */
function DocReader({ doc }: { doc: DocDto }) {
  const { href } = useOrg();
  return (
    <>
      <PageHeader
        title={doc.title}
        meta={meta(doc)}
        crumbs={[{ label: 'Library', href: href('/ai?tab=library&section=docs') }]}
      />
      <PageBody className="space-y-4">
        <DocLinks doc={doc} />
        <Panel>
          <div className="text-sm leading-relaxed whitespace-pre-wrap text-fg-2">
            {doc.body || 'This doc is empty.'}
          </div>
        </Panel>
      </PageBody>
    </>
  );
}

function DocEditor({ doc }: { doc: DocDto }) {
  const confirm = useConfirm();
  const { org, csrfToken, href } = useOrg();
  const router = useRouter();
  const projects = useProjects(org.id);
  const releases = useReleases(org.id);
  const events = useEvents(org.id);
  const update = useUpdateDoc(org.id, doc.id, csrfToken);
  const archive = useArchiveDoc(org.id, csrfToken);
  const [title, setTitle] = useState(doc.title);
  const [kind, setKind] = useState<DocKind>(doc.kind);
  const [projectId, setProjectId] = useState(doc.project?.id ?? '');
  const [releaseId, setReleaseId] = useState(doc.release?.id ?? '');
  const [eventId, setEventId] = useState(doc.event?.id ?? '');
  const [body, setBody] = useState(doc.body);
  const [saved, setSaved] = useState(false);

  const dirty =
    title !== doc.title ||
    kind !== doc.kind ||
    projectId !== (doc.project?.id ?? '') ||
    releaseId !== (doc.release?.id ?? '') ||
    eventId !== (doc.event?.id ?? '') ||
    body !== doc.body;
  const error = update.error instanceof ApiError ? update.error.body : null;
  const fieldErrors = Object.fromEntries((error?.details ?? []).map((d) => [d.path, d.message]));
  const active = (projects.data ?? []).filter(
    (project) => project.status === 'ACTIVE' || project.id === projectId,
  );

  function save() {
    if (!dirty || update.isPending) return;
    setSaved(false);
    update.mutate(
      {
        title,
        kind,
        body,
        projectId: projectId || null,
        releaseId: releaseId || null,
        eventId: eventId || null,
      },
      { onSuccess: () => setSaved(true) },
    );
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save();
  }

  // Ctrl/Cmd+S saves; leaving with unsaved changes asks first.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 's' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        save();
      }
    }
    function onLeave(event: BeforeUnloadEvent) {
      if (dirty) event.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onLeave);
    };
  });

  async function onArchive() {
    const ok = await confirm({
      title: `Archive “${doc.title}”?`,
      description: 'It leaves the library and search.',
      confirmLabel: 'Archive',
    });
    if (!ok) return;
    archive.mutate(doc.id, { onSuccess: () => router.push(href('/ai?tab=library&section=docs')) });
  }

  return (
    <form onSubmit={onSubmit}>
      <PageHeader
        title={title.trim() || 'Untitled doc'}
        meta={meta(doc)}
        crumbs={[{ label: 'Library', href: href('/ai?tab=library&section=docs') }]}
        actions={
          <>
            {saved && !dirty ? (
              <span role="status" className="text-xs text-ok">
                Saved
              </span>
            ) : dirty ? (
              <span className="text-xs text-fg-3">Unsaved changes</span>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void onArchive()}
              disabled={archive.isPending}
            >
              <Archive aria-hidden />
              Archive
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={!dirty || update.isPending}>
              {update.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save
            </Button>
          </>
        }
      />
      <PageBody className="space-y-4">
        <FormError
          message={
            error && Object.keys(fieldErrors).length === 0
              ? error.message
              : archive.error instanceof ApiError
                ? archive.error.body.message
                : null
          }
        />
        <DocLinks doc={doc} />
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem_14rem]">
          <Field label="Title" htmlFor="doc-title" error={fieldErrors.title}>
            <Input
              id="doc-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              required
            />
          </Field>
          <Field label="Type" htmlFor="doc-kind" error={fieldErrors.kind}>
            <Select
              id="doc-kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as DocKind)}
            >
              {DOC_KINDS.map((value) => (
                <option key={value} value={value}>
                  {DOC_KIND_LABEL[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Experience" htmlFor="doc-project" error={fieldErrors.projectId}>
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
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Update" htmlFor="doc-release" error={fieldErrors.releaseId}>
            <Select
              id="doc-release"
              value={releaseId}
              onChange={(event) => setReleaseId(event.target.value)}
              disabled={releases.isPending}
            >
              <option value="">Not about an update</option>
              {(releases.data ?? [])
                .filter((release) => release.status !== 'CANCELED' || release.id === releaseId)
                .map((release) => (
                  <option key={release.id} value={release.id}>
                    {release.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="LiveOps event" htmlFor="doc-event" error={fieldErrors.eventId}>
            <Select
              id="doc-event"
              value={eventId}
              onChange={(event) => setEventId(event.target.value)}
              disabled={events.isPending}
            >
              <option value="">Not about an event</option>
              {(events.data ?? []).map((liveEvent) => (
                <option key={liveEvent.id} value={liveEvent.id}>
                  {liveEvent.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field
          label="Doc"
          htmlFor="doc-body"
          hint={`Plain text. Lines starting with # are headings. ${body.length.toLocaleString()} of ${DOC_BODY_MAX.toLocaleString()} characters.`}
          error={fieldErrors.body}
        >
          <Textarea
            id="doc-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={DOC_BODY_MAX}
            rows={24}
            className="min-h-[24rem] font-sans text-sm leading-relaxed"
          />
        </Field>
      </PageBody>
    </form>
  );
}
