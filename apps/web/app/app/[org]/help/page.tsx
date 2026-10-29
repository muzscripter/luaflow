'use client';

import type { KnownIssueForUserDto, MyReportDto } from '@luaflow/contracts';
import {
  Bug,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { IssueStatus, ReportStatus } from '@/components/trust/issue-parts';
import { openReportDialog } from '@/components/trust/report-problem';
import { Button } from '@/components/ui/button';
import { Skeleton, Tag } from '@/components/ui/misc';
import { formatDateTime, plural, timeAgo } from '@/lib/format';
import {
  ISSUE_AREA_LABEL,
  REPORT_KIND_LABEL,
  useKnownIssues,
  useMyReports,
  useSetAffected,
} from '@/lib/trust';

export default function HelpPage() {
  const issues = useKnownIssues();
  const reports = useMyReports();

  return (
    <>
      <PageHeader
        title="Help and feedback"
        help={{
          title: 'Help',
          body: 'Known problems, your reports, and the docs for each feature.',
          href: '/docs',
        }}
        description="Known problems and what we are doing about them, the reports you sent, and a direct line to the shipLua team."
        actions={
          <>
            <Button variant="outline" onClick={() => openReportDialog('IDEA')}>
              <Lightbulb aria-hidden />
              Suggest an idea
            </Button>
            <Button variant="primary" onClick={() => openReportDialog('BUG')}>
              <Bug aria-hidden />
              Report a problem
            </Button>
          </>
        }
      />
      <PageBody className="space-y-8">
        <section aria-labelledby="known-issues">
          <div className="mb-2 flex items-baseline justify-between gap-4">
            <h2 id="known-issues" className="text-sm font-medium text-fg-2">
              Known issues
            </h2>
            <Link href="/status" className="text-xs text-fg-3 hover:text-fg">
              Public status page
            </Link>
          </div>
          <QueryState query={issues} loading={<Skeleton className="h-32 w-full" />}>
            {({ open, recentlyResolved }) =>
              open.length === 0 && recentlyResolved.length === 0 ? (
                <EmptyState icon={ShieldCheck} title="No known issues">
                  Nothing the team is tracking right now. If something is wrong for you, report it
                  and it will show up here once confirmed.
                </EmptyState>
              ) : (
                <div className="space-y-4">
                  {open.length > 0 ? (
                    <ul className="overflow-hidden rounded-lg bg-surface hairline">
                      {open.map((issue) => (
                        <IssueRow key={issue.id} issue={issue} />
                      ))}
                    </ul>
                  ) : null}
                  {recentlyResolved.length > 0 ? (
                    <div>
                      <h3 className="mb-2 text-xs font-medium text-fg-3">
                        Fixed in the last 30 days
                      </h3>
                      <ul className="overflow-hidden rounded-lg bg-surface hairline">
                        {recentlyResolved.map((issue) => (
                          <IssueRow key={issue.id} issue={issue} />
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )
            }
          </QueryState>
        </section>

        <section aria-labelledby="my-reports">
          <h2 id="my-reports" className="mb-2 text-sm font-medium text-fg-2">
            Your reports
          </h2>
          <QueryState query={reports} loading={<Skeleton className="h-24 w-full" />}>
            {(items) =>
              items.length === 0 ? (
                <EmptyState
                  icon={MessageSquare}
                  title="You have not sent anything yet"
                  action={
                    <Button size="sm" onClick={() => openReportDialog('FEEDBACK')}>
                      Send feedback
                    </Button>
                  }
                >
                  Bugs, rough edges and ideas all help. You will see each one&rsquo;s status and the
                  team&rsquo;s reply here.
                </EmptyState>
              ) : (
                <ul className="overflow-hidden rounded-lg bg-surface hairline">
                  {items.map((report) => (
                    <ReportRow key={report.id} report={report} />
                  ))}
                </ul>
              )
            }
          </QueryState>
        </section>

        <section aria-labelledby="more-help" className="grid gap-3 sm:grid-cols-3">
          <h2 id="more-help" className="sr-only">
            More help
          </h2>
          <HelpLink href="/changelog" title="Changelog">
            What changed in shipLua, update by update.
          </HelpLink>
          <HelpLink href="/docs" title="Documentation">
            Setup guides, the Studio plugin and the code review rules.
          </HelpLink>
          <HelpLink href="/contact" title="Contact">
            Billing, privacy or anything that is not a bug.
          </HelpLink>
        </section>
      </PageBody>
    </>
  );
}

function IssueRow({ issue }: { issue: KnownIssueForUserDto }) {
  const { csrfToken } = useOrg();
  const setAffected = useSetAffected(csrfToken);
  const resolved = issue.status === 'RESOLVED';
  return (
    <li className="border-b border-line px-4 py-4 last:border-b-0 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <IssueStatus status={issue.status} />
            <span className="text-xs text-fg-3">{ISSUE_AREA_LABEL[issue.area]}</span>
          </div>
          <p className="mt-2 text-sm font-medium text-fg">{issue.title}</p>
          <p className="mt-1 text-sm text-fg-2">{issue.summary}</p>
          {issue.workaround && !resolved ? (
            <p className="mt-2 text-xs text-fg-2">
              <span className="font-medium text-fg">Until it&rsquo;s fixed: </span>
              {issue.workaround}
            </p>
          ) : null}
          <p className="mt-2 text-xs text-fg-3">
            {resolved && issue.resolvedAt ? (
              <time dateTime={issue.resolvedAt} title={formatDateTime(issue.resolvedAt)}>
                Fixed {timeAgo(issue.resolvedAt)}
              </time>
            ) : (
              <time dateTime={issue.updatedAt} title={formatDateTime(issue.updatedAt)}>
                Updated {timeAgo(issue.updatedAt)}
              </time>
            )}
            {issue.affectedCount > 0
              ? `, ${plural(issue.affectedCount, 'person', 'people')} affected`
              : ''}
          </p>
        </div>
        {resolved ? (
          <CheckCircle2 className="hidden size-4 shrink-0 text-ok sm:block" aria-hidden />
        ) : (
          <Button
            size="sm"
            variant={issue.affectedByMe ? 'secondary' : 'outline'}
            aria-pressed={issue.affectedByMe}
            disabled={setAffected.isPending}
            onClick={() => setAffected.mutate({ id: issue.id, affected: !issue.affectedByMe })}
            className="self-start"
          >
            {issue.affectedByMe ? 'You are affected' : 'I have this too'}
          </Button>
        )}
      </div>
    </li>
  );
}

function ReportRow({ report }: { report: MyReportDto }) {
  return (
    <li className="border-b border-line px-4 py-3 last:border-b-0 sm:px-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className="truncate text-sm text-fg">{report.title}</p>
          <p className="mt-0.5 text-xs text-fg-3">
            {REPORT_KIND_LABEL[report.kind]}, sent{' '}
            <time dateTime={report.createdAt} title={formatDateTime(report.createdAt)}>
              {timeAgo(report.createdAt)}
            </time>
            {report.knownIssue ? `, linked to "${report.knownIssue.title}"` : ''}
          </p>
        </div>
        <ReportStatus status={report.status} />
      </div>
      {report.reply ? (
        <p className="mt-2 rounded-md bg-bg-subtle px-3 py-2 text-sm text-fg-2 hairline">
          <Tag className="mr-2 align-middle">shipLua team</Tag>
          {report.reply}
        </p>
      ) : null}
    </li>
  );
}

function HelpLink({ href, title, children }: { href: string; title: string; children: string }) {
  return (
    <Link
      href={href}
      className="group rounded-lg bg-surface p-4 hairline transition-colors hover:bg-surface-2"
    >
      <span className="flex items-center gap-1.5 text-sm font-medium text-fg">
        {title}
        <ExternalLink className="size-3 text-fg-3 group-hover:text-fg-2" aria-hidden />
      </span>
      <span className="mt-1 block text-xs text-fg-3">{children}</span>
    </Link>
  );
}
