import type { Metadata } from 'next';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Data handling' };

const STORED: [string, string, string][] = [
  [
    'Account',
    'Email, display name, password hash, session hashes, encrypted authenticator secret and hashed recovery codes when two-step is on',
    'While the account exists',
  ],
  ['Workspace', 'Name, members and roles, experiences you create', 'While the workspace exists'],
  [
    'Roblox connections',
    'Envelope-encrypted OAuth refresh/access tokens and scoped Open Cloud API keys, bound to the workspace; deleted on disconnect',
    'While the connection exists',
  ],
  [
    'Code review runs',
    'SHA-256 hash and size of the scripts sent, script and instance counts, duration',
    'With the experience',
  ],
  [
    'Findings',
    'Rule, location, message, a short excerpt with credentials masked, triage history',
    'With the experience',
  ],
  [
    'AI reviews',
    'The AI’s findings with a short excerpt copied from your code, model name, token counts',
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
        lead="What shipLua keeps, what it discards and why."
      />
      <div className="mt-10 overflow-x-auto rounded-lg hairline">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-surface text-2xs font-medium text-fg-2">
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
        <h2>Scripts from Studio</h2>
        <p>
          Code reviews run from the shipLua plugin in Roblox Studio. When you press Check this
          place, the plugin sends the place’s scripts and instance paths. They are held in memory
          while the review runs and are not written to disk or object storage. Only the facts listed
          above are saved. Checking unchanged scripts produces the same hash, which is how the
          report can tell you nothing changed. shipLua does not accept uploaded place files.
        </p>
        <h2>Excerpts</h2>
        <p>
          To make findings useful, each one stores a few lines of the script around the issue.
          Patterns that look like credentials, such as Discord webhook tokens, bearer tokens and
          common API key formats, are masked before anything is stored. Masking is pattern-based and
          cannot recognise every secret, which is why credentials in scripts are reported as
          findings in their own right.
        </p>
        <h2>Player feedback</h2>
        <p>
          Notes players send through your game&apos;s feedback form are stored with a pseudonymous
          player code, never a Roblox name or id, and names of players in the server are replaced
          before the note is sent. They are deleted automatically 30 days after they arrive, or
          after the period your studio picks (7 to 365 days).
        </p>
        <h2>Deletion</h2>
        <p>
          You can delete your account yourself in Settings. Your personal data is erased, Roblox
          connections you granted are revoked, and work you shared in a studio stays with your name
          replaced. Closing a workspace or removing an experience hides it; to have it erased, email
          support@shiplua.com and we will do it within 30 days. Activity log entries are kept for
          security.
        </p>
        <h2>AI processing</h2>
        <p>
          Code reviews use deterministic rules and do not send your code to an AI model. AI review
          is a separate, opt-in step you turn on in the Studio plugin. Owners, admins and developers
          can ask for it; analysts and viewers cannot.
        </p>
        <p>
          When you ask for one, shipLua picks the server scripts most likely to matter (ones that
          handle remotes, data stores, purchases or per-frame work, plus any the code review
          flagged), masks credentials, and seals them with the workspace’s envelope key. The worker
          sends them to Anthropic’s API, and the sealed copy is erased as soon as the review ends,
          whether it succeeds or fails. If it never runs, it is erased after 24 hours. Scripts with
          none of those signals, such as plain UI code, are not sent.
        </p>
        <p>
          The AI can only answer; it has no tools and cannot change anything. Each of its findings
          must name a check from a fixed list and a line that exists in the code sent, or it is
          dropped. The excerpt you see is copied from your code by shipLua, not written by the
          model. AI findings are shown apart from the rule-based findings and are suggestions to
          verify.
        </p>
      </Prose>
    </>
  );
}
