import {
  PLAYBOOK_ETHICS,
  PLAYBOOK_NOTE,
  PLAYBOOK_TOPICS,
  RETENTION_BARS,
  entriesForTopic,
} from '@luaflow/playbook';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Game design playbook' };

const pct = (value: number) => `${Math.round(value * 100)}%`;
const RETENTION_ROWS = [
  ['Day 1', RETENTION_BARS.ForwardD1Retention],
  ['Day 7', RETENTION_BARS.ForwardD7Retention],
  ['Day 30', RETENTION_BARS.ForwardD30Retention],
] as const;

export default function PlaybookOverview() {
  return (
    <>
      <PageHeader
        eyebrow="Game design playbook"
        title="Why players stay, pay and share"
        lead="Proven Roblox design ideas, from the first minute to your Discord, each tied to the number it usually moves."
      />
      <Prose className="mt-10">
        <p>
          Every chapter answers one question. Start with the number you are failing on Insights,
          then open the chapter that moves it. In the app, each game has a <strong>Playbook</strong>{' '}
          page that compares your stored Roblox numbers with these ideas, asks a few questions about
          your game, and shows only ideas that fit it. The AI assistant reads the same playbook.
        </p>
        <Callout title="Guidance, not data">{PLAYBOOK_NOTE}</Callout>
      </Prose>

      <ul className="mt-10 grid gap-3 sm:grid-cols-2">
        {PLAYBOOK_TOPICS.map((topic) => (
          <li key={topic.id}>
            <Link
              href={`/docs/playbook/${topic.id}`}
              className="flex h-full flex-col rounded-lg bg-surface p-4 hairline transition-colors hover:bg-surface-2"
            >
              <span className="text-sm font-medium text-fg">{topic.title}</span>
              <span className="mt-1 text-sm leading-6 text-fg-2">{topic.question}</span>
              <span className="mt-3 text-2xs text-fg-3">
                {entriesForTopic(topic.id).length} ideas
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <Prose className="mt-4">
        <h2 id="retention-bars">Retention bars</h2>
        <p>
          Community rules of thumb for day N retention. ShipLua prefers Roblox’s own benchmarks for
          similar experiences when it has them, and labels these bars as rules of thumb wherever it
          uses them.
        </p>
      </Prose>
      <div className="mt-4 max-w-2xl overflow-x-auto rounded-lg hairline">
        <table className="w-full min-w-[420px] text-left text-sm">
          <thead className="bg-surface text-2xs font-medium text-fg-3">
            <tr>
              <th className="px-4 py-2.5 font-mono font-medium">Metric</th>
              <th className="px-4 py-2.5 font-mono font-medium">Good</th>
              <th className="px-4 py-2.5 font-mono font-medium">Great</th>
              <th className="px-4 py-2.5 font-mono font-medium">Excellent</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {RETENTION_ROWS.map(([label, bars]) => (
              <tr key={label}>
                <td className="px-4 py-3 font-medium text-fg">{label}</td>
                <td className="px-4 py-3 text-fg-2">{pct(bars.good)}</td>
                <td className="px-4 py-3 text-fg-2">{pct(bars.great)}</td>
                <td className="px-4 py-3 text-fg-2">{pct(bars.excellent)}+</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Prose className="mt-4">
        <p>
          Retention compounds: a game that keeps a few more players each day ends up far bigger by
          day 30, and Roblox discovery rewards long term retention with more impressions.
        </p>
        <h2>Where to start</h2>
        <p>
          Work in order:{' '}
          <Link href="/docs/playbook/order-of-work">
            fix day 1, build day 7, add pricing, then grow the community
          </Link>
          . Promotion spend comes after the first two; the ad readiness check in Insights says the
          same from your own numbers.
        </p>
        <Callout title="Who is playing" tone="warn">
          {PLAYBOOK_ETHICS}
        </Callout>
      </Prose>
    </>
  );
}
