import type { Metadata } from 'next';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Data handling' };

const STORED: [string, string, string][] = [
  ['Account', 'Email, display name, password hash, session hashes', 'While the account exists'],
  ['Workspace', 'Name, members and roles, experiences you create', 'While the workspace exists'],
  [
    'Audit runs',
    'File name, SHA-256 hash, size, script and instance counts, duration',
    'With the experience',
  ],
  [
    'Findings',
    'Rule, location, message, a short excerpt with credentials masked, triage history',
    'With the experience',
  ],
  ['Activity log', 'Who did what and when, with IP address and user agent', 'Append-only'],
];

export default function DataHandlingPage() {
  return (
    <>
      <PageHeader
        eyebrow="Trust"
        title="Data handling"
        lead="What LuaFlow keeps, what it discards and why."
      />
      <div className="mt-10 overflow-x-auto rounded-lg hairline">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-surface text-2xs tracking-[0.1em] text-fg-3 uppercase">
            <tr>
              <th className="px-4 py-2.5 font-mono font-medium">Data</th>
              <th className="px-4 py-2.5 font-mono font-medium">What we keep</th>
              <th className="px-4 py-2.5 font-mono font-medium">How long</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {STORED.map(([kind, what, retention]) => (
              <tr key={kind}>
                <td className="px-4 py-3 align-top font-medium text-fg">{kind}</td>
                <td className="px-4 py-3 align-top text-fg-2">{what}</td>
                <td className="px-4 py-3 align-top text-fg-3">{retention}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Prose className="mt-10">
        <h2>Uploads</h2>
        <p>
          The file you upload is held in memory while Guardian parses it and is not written to disk
          or object storage. Only the facts listed above are saved. Uploading the same file twice
          produces the same hash, which is how the report can tell you nothing changed.
        </p>
        <h2>Excerpts</h2>
        <p>
          To make findings useful, each one stores a few lines of the script around the issue.
          Patterns that look like credentials, such as Discord webhook tokens, bearer tokens and
          common API key formats, are masked before anything is stored. Masking is pattern-based and
          cannot recognise every secret, which is why credentials in scripts are reported as
          findings in their own right.
        </p>
        <h2>Deletion</h2>
        <p>
          Self-service deletion of accounts and workspaces is in development. Until it ships, email
          the address from your early-access invitation and we will delete your data, except
          activity log entries we are required to keep for security.
        </p>
        <h2>AI processing</h2>
        <p>
          Guardian audits use deterministic rules and do not send your code to an AI model. If
          AI-assisted features are added, this page will say exactly what is sent and when, and they
          will be opt-in per workspace.
        </p>
      </Prose>
    </>
  );
}
