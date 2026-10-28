import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'What shipLua stores, who can see it, who processes it and how to delete it.',
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Legal"
        title="Privacy policy"
        lead="What shipLua stores, who can see it, and how to have it deleted. Last updated 27 October 2026."
      />
      <Prose className="mt-10">
        <h2>What we store</h2>
        <ul>
          <li>
            <strong>Your account:</strong> email address, display name, a hash of your password, and
            hashes of your sign-in sessions.
          </li>
          <li>
            <strong>Roblox sign-in:</strong> your Roblox user ID, username and avatar. shipLua never
            asks for, sees or stores your Roblox password or cookie.
          </li>
          <li>
            <strong>Roblox connections:</strong> the Open Cloud access tokens you approve, encrypted
            at rest and used only for the read access you granted.
          </li>
          <li>
            <strong>Your studio&rsquo;s work:</strong> experiences, tasks, releases, audit results
            and findings, agent runs and approvals.
          </li>
          <li>
            <strong>Uploaded place files:</strong> scanned in memory and not kept. Only the audit
            facts and findings are saved, with a few lines around each finding and credentials
            masked.
          </li>
          <li>
            <strong>Activity and server logs:</strong> who did what and when, with IP address and
            browser, for security.
          </li>
        </ul>
        <p>
          The full list, with how long each item is kept, is on the{' '}
          <Link href="/docs/data-handling">data handling</Link> page.
        </p>

        <h2>Who can see it</h2>
        <p>
          Only members of your studio, according to their role. Workspaces are isolated from each
          other in code and in the database. We do not sell your data or use it for advertising.
        </p>

        <h2>Who processes it for us</h2>
        <ul>
          <li>
            <strong>Roblox</strong>, through its official APIs, to read the data you connect.
          </li>
          <li>
            <strong>Render</strong>, which hosts the website, API and database.
          </li>
          <li>
            <strong>Our email provider</strong>, to send sign-in and account emails.
          </li>
          <li>
            <strong>Anthropic</strong>, only for optional AI features your studio turns on, and only
            with your studio&rsquo;s own data. Scripts sent for AI review are sealed and erased when
            the review ends, or after 24 hours if it never runs.
          </li>
        </ul>

        <h2>Cookies</h2>
        <p>One sign-in cookie to keep you logged in. No advertising or tracking cookies.</p>

        <h2>Deleting your data</h2>
        <p>
          Self-service deletion of accounts and studios is in development. Until then, ask through
          the <Link href="/contact">contact page</Link> and we will delete your account or studio,
          except activity log entries we must keep for security.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about your data: use the <Link href="/contact">contact page</Link>.
        </p>
      </Prose>
    </div>
  );
}
