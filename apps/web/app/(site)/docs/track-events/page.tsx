import type { Metadata } from 'next';
import Link from 'next/link';
import { CodeBlock } from '@/components/site/code-block';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Track events' };

const EXAMPLES = `-- Progression: tutorial and levels (Start, Complete or Fail, then up to 3 parts)
ShipLua:TrackProgression(player, "Start", "Tutorial")
ShipLua:TrackProgression(player, "Complete", "Tutorial")

-- Design: anything else worth counting, as Part:Part names
ShipLua:TrackDesign(player, "Quest:Complete:Dragon")

-- Economy: where soft currency comes from and goes
ShipLua:TrackResource(player, "Sink", "Coins", 250, "Shop", "Sword")

-- Developer products: call from your ProcessReceipt handler
ShipLua:TrackDeveloperProduct(receiptInfo)

-- Funnels: numbered steps of a flow
ShipLua:TrackFunnelStep(player, "Shop", 1, "Opened")

-- Errors you catch yourself
ShipLua:TrackError(player, "Shop:Purchase", "Inventory full")`;

export default function TrackEvents() {
  return (
    <>
      <PageHeader
        eyebrow="Analytics SDK"
        title="Track events"
        lead="Sessions and game pass purchases are automatic. Add a handful of calls for the moments you care about."
      />
      <Prose className="mt-10">
        <CodeBlock label="Server Script" code={EXAMPLES} />

        <h2>Naming</h2>
        <ul>
          <li>
            Use PascalCase parts joined by colons, up to five parts:{' '}
            <code>Quest:Complete:Dragon</code>. Explore and funnels can match a prefix such as{' '}
            <code>Quest:*</code>.
          </li>
          <li>
            Keep names a fixed vocabulary. Put changing values in the number argument or in up to 20
            small properties, never in the name.
          </li>
          <li>
            Never send names, chat or free text from players. Roblox user ids are turned into a
            private key per experience before anything is stored.
          </li>
        </ul>

        <h2>What each page uses</h2>
        <ul>
          <li>
            <strong>Realtime, Engagement, Player spread</strong>: sessions (automatic).
          </li>
          <li>
            <strong>Monetization</strong>: game passes (automatic) and developer products.
          </li>
          <li>
            <Link href="/docs/funnels">Funnels</Link>: any two to ten events in order, such as
            tutorial steps. <Link href="/docs/saved-funnels">Save one</Link> to open the same steps
            again.
          </li>
          <li>
            <strong>Health</strong>: errors with <code>TrackErrors = true</code>, server FPS and
            memory with <code>TrackPerformance = true</code>.
          </li>
        </ul>

        <Callout title="Check what arrives">
          The <strong>Live events</strong> tab on Realtime shows events within seconds, including
          test events from Studio, and the SDK status tab lists anything shipLua refused and why.
        </Callout>
        <p>
          Next: <Link href="/docs/ab-testing">A/B testing</Link>.
        </p>
      </Prose>
    </>
  );
}
