import type { KnownIssueDto } from '@luaflow/contracts';
import { CheckCircle2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/site/prose';
import { IssueStatus } from '@/components/trust/issue-parts';
import { ANNOUNCEMENT_LEVEL_LABEL, ISSUE_AREA_LABEL } from '@/lib/trust-labels';
import { getPublicStatus } from '@/lib/status';

export const metadata: Metadata = {
  title: 'Status and known issues',
  description:
    'Problems the ShipLua team has confirmed, what we are doing about them, and workarounds.',
};

export const revalidate = 30;

const when = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});
const formatUtc = (iso: string) => `${when.format(new Date(iso))} UTC`;

export default async function StatusPage() {
  const status = await getPublicStatus();

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Status"
        title="Status and known issues"
        lead="Problems the ShipLua team has confirmed, what we are doing about them, and what to do in the meantime. The team updates this page by hand."
      />

      {!status ? (
        <div className="mt-12 max-w-3xl rounded-xl bg-surface px-6 py-10 text-center hairline">
          <p className="text-[15px] text-fg">The status list could not be loaded just now.</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-fg-3">
            That can mean ShipLua is having trouble. Try again in a minute, or{' '}
            <Link href="/contact" className="text-fg underline underline-offset-4">
              contact us
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="mt-12 max-w-3xl space-y-12">
          {status.announcements.length > 0 ? (
            <section aria-labelledby="announcements" className="space-y-3">
              <h2 id="announcements" className="text-sm font-medium text-fg-3">
                Announcements
              </h2>
              {status.announcements.map((item) => (
                <article key={item.id} className="rounded-xl bg-surface p-5 hairline">
                  <p className="text-xs font-medium text-fg-3">
                    {ANNOUNCEMENT_LEVEL_LABEL[item.level]}
                  </p>
                  <h3 className="mt-1 text-[15px] font-medium text-fg">{item.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-fg-2">{item.body}</p>
                  {item.linkUrl && item.linkLabel ? (
                    <a
                      href={item.linkUrl}
                      rel="noopener noreferrer"
                      className="mt-2 inline-block text-sm text-fg underline underline-offset-4"
                    >
                      {item.linkLabel}
                    </a>
                  ) : null}
                </article>
              ))}
            </section>
          ) : null}

          <section aria-labelledby="open-issues">
            <h2 id="open-issues" className="mb-3 text-sm font-medium text-fg-3">
              Known issues
            </h2>
            {status.open.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl bg-surface p-5 hairline">
                <CheckCircle2 className="size-5 shrink-0 text-ok" aria-hidden />
                <div>
                  <p className="text-[15px] text-fg">No known issues right now</p>
                  <p className="mt-0.5 text-sm text-fg-3">
                    Seeing a problem? Report it from the dashboard and we will look into it.
                  </p>
                </div>
              </div>
            ) : (
              <ul className="space-y-3">
                {status.open.map((issue) => (
                  <IssueCard key={issue.id} issue={issue} />
                ))}
              </ul>
            )}
          </section>

          {status.recentlyResolved.length > 0 ? (
            <section aria-labelledby="resolved">
              <h2 id="resolved" className="mb-3 text-sm font-medium text-fg-3">
                Fixed in the last 30 days
              </h2>
              <ul className="space-y-3">
                {status.recentlyResolved.map((issue) => (
                  <IssueCard key={issue.id} issue={issue} />
                ))}
              </ul>
            </section>
          ) : null}

          <section
            aria-labelledby="report"
            className="flex flex-col items-start justify-between gap-4 border-t border-line pt-8 sm:flex-row sm:items-center"
          >
            <div>
              <h2 id="report" className="text-[15px] font-medium text-fg">
                Something wrong that is not listed?
              </h2>
              <p className="mt-1 text-sm text-fg-3">
                Signed in, use Report a problem in the account menu. Otherwise, write to us.
              </p>
            </div>
            <div className="flex gap-4 text-sm">
              <Link href="/changelog" className="text-fg-2 hover:text-fg">
                Changelog
              </Link>
              <Link href="/contact" className="text-fg underline underline-offset-4">
                Contact
              </Link>
            </div>
          </section>
          <p className="text-xs text-fg-4">Updated {formatUtc(status.updatedAt)}</p>
        </div>
      )}
    </div>
  );
}

function IssueCard({ issue }: { issue: KnownIssueDto }) {
  const resolved = issue.status === 'RESOLVED';
  return (
    <li className="rounded-xl bg-surface p-5 hairline">
      <div className="flex flex-wrap items-center gap-2">
        <IssueStatus status={issue.status} />
        <span className="text-xs text-fg-3">{ISSUE_AREA_LABEL[issue.area]}</span>
      </div>
      <h3 className="mt-2 text-[15px] font-medium text-fg">{issue.title}</h3>
      <p className="mt-1 text-sm leading-6 text-fg-2">{issue.summary}</p>
      {issue.workaround && !resolved ? (
        <p className="mt-3 rounded-md bg-bg-subtle px-3 py-2 text-sm leading-6 text-fg-2 hairline">
          <span className="font-medium text-fg">Until it&rsquo;s fixed: </span>
          {issue.workaround}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-fg-3">
        {resolved && issue.resolvedAt
          ? `Fixed ${formatUtc(issue.resolvedAt)}`
          : `Updated ${formatUtc(issue.updatedAt)}`}
        {issue.affectedCount > 0
          ? `, ${issue.affectedCount} ${issue.affectedCount === 1 ? 'person' : 'people'} affected`
          : ''}
      </p>
    </li>
  );
}
