'use client';

import type {
  AdminKnownIssueDto,
  AdminReportDto,
  AnnouncementAudienceDto,
  AnnouncementDto,
  AnnouncementLevelDto,
  KnownIssueAreaDto,
  KnownIssueStatusDto,
  ReportStatusDto,
} from '@luaflow/contracts';
import { ArrowLeft, Inbox, Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { IssueStatus, ReportStatus } from '@/components/trust/issue-parts';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Panel, Skeleton, Tag } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { formText } from '@/lib/form';
import { formatDateTime, plural, timeAgo } from '@/lib/format';
import { useMe } from '@/lib/queries';
import {
  ANNOUNCEMENT_LEVEL_LABEL,
  ISSUE_AREA_LABEL,
  ISSUE_STATUS_LABEL,
  REPORT_KIND_LABEL,
  REPORT_STATUS_LABEL,
  useIsTrustAdmin,
  useTrustAdmin,
  useTrustAdminMutations,
} from '@/lib/trust';

type View = 'open' | 'closed' | 'all';

/** The ShipLua team's inbox for bug reports, plus known issues and announcements. */
export default function TrustAdminPage() {
  const isAdmin = useIsTrustAdmin();
  const [view, setView] = useState<View>('open');
  const overview = useTrustAdmin(view, isAdmin.data === true);

  return (
    <div className="min-h-dvh">
      <PageHeader
        crumbs={[{ label: 'Dashboard', href: '/app' }]}
        title="Reports and status"
        description="Bug reports and feedback from members, the public known-issues list, and announcements. Only the ShipLua team can see this page."
      />
      <PageBody className="space-y-8">
        <QueryState query={isAdmin}>
          {(allowed) =>
            !allowed ? (
              <EmptyState title="Not found">
                This page is for the ShipLua team.{' '}
                <Link href="/app" className="text-fg underline underline-offset-4">
                  Back to the dashboard
                </Link>
              </EmptyState>
            ) : (
              <QueryState query={overview} loading={<Skeleton className="h-96 w-full" />}>
                {(data) => (
                  <>
                    <Panel
                      title="Reports"
                      description={`${plural(data.counts.new, 'new report')}, ${data.counts.open} open, ${data.counts.total} in total`}
                      actions={
                        <Select
                          aria-label="Show reports"
                          value={view}
                          onChange={(event) => setView(event.target.value as View)}
                          className="w-36"
                        >
                          <option value="open">Open</option>
                          <option value="closed">Closed</option>
                          <option value="all">All</option>
                        </Select>
                      }
                      bodyClassName="p-0"
                    >
                      {data.reports.length === 0 ? (
                        <div className="p-4">
                          <EmptyState icon={Inbox} title="Nothing here">
                            No {view === 'all' ? '' : `${view} `}reports.
                          </EmptyState>
                        </div>
                      ) : (
                        <ul>
                          {data.reports.map((report) => (
                            <ReportItem key={report.id} report={report} issues={data.knownIssues} />
                          ))}
                        </ul>
                      )}
                    </Panel>
                    <IssuesPanel issues={data.knownIssues} />
                    <AnnouncementsPanel announcements={data.announcements} />
                  </>
                )}
              </QueryState>
            )
          }
        </QueryState>
        <Link
          href="/app"
          className="inline-flex items-center gap-1.5 text-xs text-fg-3 hover:text-fg"
        >
          <ArrowLeft className="size-3" aria-hidden />
          Back to the dashboard
        </Link>
      </PageBody>
    </div>
  );
}

function useCsrf() {
  return useMe().data?.csrfToken ?? '';
}

function errorsFrom(caught: unknown, fallback: string) {
  if (caught instanceof ApiError) {
    const fields = Object.fromEntries((caught.body.details ?? []).map((d) => [d.path, d.message]));
    return { fields, message: Object.keys(fields).length ? null : caught.body.message };
  }
  return { fields: {}, message: fallback };
}

// ───────────── Reports ─────────────

function ReportItem({ report, issues }: { report: AdminReportDto; issues: AdminKnownIssueDto[] }) {
  const { updateReport } = useTrustAdminMutations(useCsrf());
  const [open, setOpen] = useState(report.status === 'NEW');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    try {
      await updateReport.mutateAsync({
        id: report.id,
        body: {
          status: formText(form, 'status') as ReportStatusDto,
          reply: formText(form, 'reply'),
          teamNote: formText(form, 'teamNote'),
          knownIssueId: formText(form, 'knownIssueId') || null,
        },
      });
      setOpen(false);
    } catch (caught) {
      const { fields, message } = errorsFrom(caught, 'Not saved. Check your connection.');
      setError(message ?? Object.values(fields).join(' '));
    }
  }

  return (
    <li className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full flex-col gap-2 px-4 py-3 text-left hover:bg-surface-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      >
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <Tag>{REPORT_KIND_LABEL[report.kind]}</Tag>
            <span className="truncate text-sm text-fg">{report.title}</span>
          </span>
          <span className="mt-0.5 block text-xs text-fg-3">
            {report.reporter.displayName}
            {report.studio ? ` in ${report.studio.name}` : ''},{' '}
            <time dateTime={report.createdAt} title={formatDateTime(report.createdAt)}>
              {timeAgo(report.createdAt)}
            </time>
          </span>
        </span>
        <ReportStatus status={report.status} />
      </button>
      {open ? (
        <div className="space-y-4 border-t border-line bg-bg-subtle px-4 py-4">
          <p className="text-sm whitespace-pre-wrap text-fg-2">{report.details}</p>
          <dl className="grid gap-x-6 gap-y-1 text-xs text-fg-3 sm:grid-cols-3">
            <Meta label="Page">{report.page ?? 'Not given'}</Meta>
            <Meta label="Browser">{report.browser ?? 'Unknown'}</Meta>
            <Meta label="Contact">
              {report.reporter.email ? (
                <a
                  href={`mailto:${report.reporter.email}`}
                  className="text-fg underline underline-offset-4"
                >
                  {report.reporter.email}
                </a>
              ) : (
                'Did not allow contact'
              )}
            </Meta>
          </dl>
          <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Status" htmlFor={`status-${report.id}`}>
                <Select id={`status-${report.id}`} name="status" defaultValue={report.status}>
                  {(Object.keys(REPORT_STATUS_LABEL) as ReportStatusDto[]).map((value) => (
                    <option key={value} value={value}>
                      {REPORT_STATUS_LABEL[value]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Known issue" htmlFor={`issue-${report.id}`}>
                <Select
                  id={`issue-${report.id}`}
                  name="knownIssueId"
                  defaultValue={report.knownIssue?.id ?? ''}
                >
                  <option value="">Not linked</option>
                  {issues.map((issue) => (
                    <option key={issue.id} value={issue.id}>
                      {issue.title}
                      {issue.published ? '' : ' (hidden)'}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              label="Reply to the reporter"
              htmlFor={`reply-${report.id}`}
              hint="Shown to them on Help and feedback."
            >
              <Textarea
                id={`reply-${report.id}`}
                name="reply"
                maxLength={2000}
                defaultValue={report.reply ?? ''}
                className="min-h-16 font-sans text-sm leading-6"
              />
            </Field>
            <Field label="Team note" htmlFor={`note-${report.id}`} hint="Private to the team.">
              <Textarea
                id={`note-${report.id}`}
                name="teamNote"
                maxLength={2000}
                defaultValue={report.teamNote ?? ''}
                className="min-h-16 font-sans text-sm leading-6"
              />
            </Field>
            <FormError message={error} />
            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={updateReport.isPending}>
                {updateReport.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Save
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </li>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="inline text-fg-3">{label}: </dt>
      <dd className="inline break-words text-fg-2">{children}</dd>
    </div>
  );
}

// ───────────── Known issues ─────────────

function IssuesPanel({ issues }: { issues: AdminKnownIssueDto[] }) {
  const [editing, setEditing] = useState<string | null>(null); // An issue id, or 'new'.
  return (
    <Panel
      title="Known issues"
      description="Published issues show on the public status page and in every dashboard."
      actions={
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus aria-hidden />
          New issue
        </Button>
      }
      bodyClassName="p-0"
    >
      {editing === 'new' ? <IssueForm issue={null} onDone={() => setEditing(null)} /> : null}
      {issues.length === 0 && editing !== 'new' ? (
        <p className="px-4 py-6 text-sm text-fg-3">
          No known issues. Add one when a report is confirmed.
        </p>
      ) : (
        <ul>
          {issues.map((issue) =>
            editing === issue.id ? (
              <li key={issue.id} className="border-b border-line last:border-b-0">
                <IssueForm issue={issue} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li
                key={issue.id}
                className="flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <IssueStatus status={issue.status} />
                    {issue.published ? null : <Tag>Hidden</Tag>}
                    <span className="truncate text-sm text-fg">{issue.title}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-fg-3">
                    {ISSUE_AREA_LABEL[issue.area]}, {plural(issue.reportCount, 'report')},{' '}
                    {plural(issue.affectedCount, 'person', 'people')} affected, updated{' '}
                    {timeAgo(issue.updatedAt)}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setEditing(issue.id)}>
                  Edit
                </Button>
              </li>
            ),
          )}
        </ul>
      )}
    </Panel>
  );
}

function IssueForm({ issue, onDone }: { issue: AdminKnownIssueDto | null; onDone: () => void }) {
  const { saveIssue } = useTrustAdminMutations(useCsrf());
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const id = issue?.id ?? 'new';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});
    try {
      await saveIssue.mutateAsync({
        id: issue?.id ?? null,
        body: {
          title: formText(form, 'title'),
          summary: formText(form, 'summary'),
          workaround: formText(form, 'workaround'),
          status: formText(form, 'status') as KnownIssueStatusDto,
          area: formText(form, 'area') as KnownIssueAreaDto,
          published: form.get('published') === 'on',
        },
      });
      onDone();
    } catch (caught) {
      const { fields, message } = errorsFrom(caught, 'Not saved. Check your connection.');
      setFieldErrors(fields);
      setError(message);
    }
  }

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="space-y-4 border-b border-line bg-bg-subtle px-4 py-4"
    >
      <Field label="Title" htmlFor={`issue-title-${id}`} error={fieldErrors.title}>
        <Input
          id={`issue-title-${id}`}
          name="title"
          maxLength={140}
          defaultValue={issue?.title ?? ''}
          placeholder="Studio plugin asks to sign in again"
          autoFocus
        />
      </Field>
      <Field
        label="What people see"
        htmlFor={`issue-summary-${id}`}
        error={fieldErrors.summary}
        hint="Public. Plain words, no internal details."
      >
        <Textarea
          id={`issue-summary-${id}`}
          name="summary"
          maxLength={2000}
          defaultValue={issue?.summary ?? ''}
          className="min-h-16 font-sans text-sm leading-6"
        />
      </Field>
      <Field
        label="Workaround"
        htmlFor={`issue-workaround-${id}`}
        error={fieldErrors.workaround}
        hint="Optional. What to do until it is fixed."
      >
        <Input
          id={`issue-workaround-${id}`}
          name="workaround"
          maxLength={1000}
          defaultValue={issue?.workaround ?? ''}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Status" htmlFor={`issue-status-${id}`}>
          <Select
            id={`issue-status-${id}`}
            name="status"
            defaultValue={issue?.status ?? 'INVESTIGATING'}
          >
            {(Object.keys(ISSUE_STATUS_LABEL) as KnownIssueStatusDto[]).map((value) => (
              <option key={value} value={value}>
                {ISSUE_STATUS_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Area" htmlFor={`issue-area-${id}`}>
          <Select id={`issue-area-${id}`} name="area" defaultValue={issue?.area ?? 'DASHBOARD'}>
            {(Object.keys(ISSUE_AREA_LABEL) as KnownIssueAreaDto[]).map((value) => (
              <option key={value} value={value}>
                {ISSUE_AREA_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <label className="flex items-center gap-2.5 text-sm text-fg-2">
        <input
          type="checkbox"
          name="published"
          defaultChecked={issue?.published ?? true}
          className="size-3.5 accent-[var(--color-accent)]"
        />
        Show on the public status page
      </label>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={saveIssue.isPending}>
          {saveIssue.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {issue ? 'Save issue' : 'Add issue'}
        </Button>
      </div>
    </form>
  );
}

// ───────────── Announcements ─────────────

function AnnouncementsPanel({
  announcements,
}: {
  announcements: (AnnouncementDto & { active: boolean })[];
}) {
  const { endAnnouncement } = useTrustAdminMutations(useCsrf());
  const [creating, setCreating] = useState(false);
  return (
    <Panel
      title="Announcements"
      description="One banner at a time: the newest live one. Public ones also show on the status page."
      actions={
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          New announcement
        </Button>
      }
      bodyClassName="p-0"
    >
      {creating ? <AnnouncementForm onDone={() => setCreating(false)} /> : null}
      {announcements.length === 0 && !creating ? (
        <p className="px-4 py-6 text-sm text-fg-3">No announcements yet.</p>
      ) : (
        <ul>
          {announcements.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Tag>{ANNOUNCEMENT_LEVEL_LABEL[item.level]}</Tag>
                  <Tag>{item.audience === 'PUBLIC' ? 'Public' : 'Members'}</Tag>
                  <span className="truncate text-sm text-fg">{item.title}</span>
                </div>
                <p className="mt-0.5 text-xs text-fg-3">
                  {item.active
                    ? 'Live now'
                    : new Date(item.startsAt) > new Date()
                      ? `Starts ${formatDateTime(item.startsAt)}`
                      : 'Ended'}
                  {item.endsAt && item.active ? `, ends ${formatDateTime(item.endsAt)}` : ''}
                </p>
              </div>
              {item.active || new Date(item.startsAt) > new Date() ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={endAnnouncement.isPending}
                  onClick={() => endAnnouncement.mutate(item.id)}
                >
                  End now
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function AnnouncementForm({ onDone }: { onDone: () => void }) {
  const { saveAnnouncement } = useTrustAdminMutations(useCsrf());
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});
    const optional = (name: string) => formText(form, name).trim() || null;
    const endsAt = optional('endsAt');
    try {
      await saveAnnouncement.mutateAsync({
        id: null,
        body: {
          title: formText(form, 'title'),
          body: formText(form, 'body'),
          level: formText(form, 'level') as AnnouncementLevelDto,
          audience: formText(form, 'audience') as AnnouncementAudienceDto,
          linkUrl: optional('linkUrl'),
          linkLabel: optional('linkLabel'),
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        },
      });
      onDone();
    } catch (caught) {
      const { fields, message } = errorsFrom(caught, 'Not saved. Check your connection.');
      setFieldErrors(fields);
      setError(message);
    }
  }

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="space-y-4 border-b border-line bg-bg-subtle px-4 py-4"
    >
      <Field label="Title" htmlFor="ann-title" error={fieldErrors.title}>
        <Input
          id="ann-title"
          name="title"
          maxLength={120}
          autoFocus
          placeholder="Insights is live"
        />
      </Field>
      <Field label="Message" htmlFor="ann-body" error={fieldErrors.body}>
        <Input
          id="ann-body"
          name="body"
          maxLength={1000}
          placeholder="Daily Roblox numbers for every experience you connect."
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Kind" htmlFor="ann-level">
          <Select id="ann-level" name="level" defaultValue="NEW">
            {(Object.keys(ANNOUNCEMENT_LEVEL_LABEL) as AnnouncementLevelDto[]).map((value) => (
              <option key={value} value={value}>
                {ANNOUNCEMENT_LEVEL_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Who sees it" htmlFor="ann-audience">
          <Select id="ann-audience" name="audience" defaultValue="SIGNED_IN">
            <option value="SIGNED_IN">Members in the dashboard</option>
            <option value="PUBLIC">Everyone, incl. the status page</option>
          </Select>
        </Field>
        <Field label="Ends" htmlFor="ann-ends" error={fieldErrors.endsAt} hint="Optional.">
          <Input
            id="ann-ends"
            name="endsAt"
            type="datetime-local"
            className="[color-scheme:dark]"
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <Field label="Link" htmlFor="ann-link" error={fieldErrors.linkUrl} hint="Optional, https.">
          <Input
            id="ann-link"
            name="linkUrl"
            type="url"
            placeholder="https://shiplua.com/changelog"
          />
        </Field>
        <Field label="Link text" htmlFor="ann-link-label" error={fieldErrors.linkLabel}>
          <Input id="ann-link-label" name="linkLabel" maxLength={40} placeholder="What changed" />
        </Field>
      </div>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={saveAnnouncement.isPending}>
          {saveAnnouncement.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Publish
        </Button>
      </div>
    </form>
  );
}
