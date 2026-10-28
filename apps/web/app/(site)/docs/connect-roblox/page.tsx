import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Connect Roblox' };

export default function ConnectRoblox() {
  return (
    <>
      <PageHeader
        eyebrow="Start here"
        title="Connect Roblox"
        lead="Signing in with Roblox proves who you are. Connecting Roblox to your studio lets shipLua read your games' analytics."
      />
      <Prose className="mt-10">
        <h2>Sign-in and connection are different</h2>
        <ul>
          <li>
            <strong>Sign in with Roblox</strong> asks only for your Roblox identity (
            <code>openid</code>, <code>profile</code>). It logs you in to shipLua and nothing else.
          </li>
          <li>
            <strong>Connect Roblox</strong> (Integrations in your workspace) asks Roblox for
            read-only access to your experiences: <code>universe.analytics:read</code>,{' '}
            <code>game-pass:read</code> and <code>developer-product:read</code>. shipLua stores the
            tokens encrypted for your studio only.
          </li>
        </ul>

        <h2>Steps</h2>
        <ol>
          <li>
            In shipLua, open <strong>Integrations</strong> and choose{' '}
            <strong>Connect with Roblox</strong>. Leave the experience as “The ones I pick on
            Roblox”, or link the connection to one experience first.
          </li>
          <li>
            On roblox.com, pick the experiences shipLua may read and approve. You come straight
            back.
          </li>
          <li>
            Those experiences are linked. Any that are not in shipLua yet can be added from the same
            page. Roblox analytics are daily.
          </li>
        </ol>
        <p>
          Teams that manage keys on the Creator Hub can paste a read-only Open Cloud API key
          instead. See <Link href="/docs/integrations">Integrations</Link>.
        </p>

        <Callout title="Never your password or cookie">
          shipLua never asks for your Roblox password or <code>.ROBLOSECURITY</code> cookie. Anyone
          who asks for them is not ShipLua.
        </Callout>

        <h2>Limits worth knowing</h2>
        <ul>
          <li>Roblox OAuth for third-party apps is in beta.</li>
          <li>
            Roblox keeps 28 days of some health metrics, and the latest day can be marked projected
            until Roblox finalizes it.
          </li>
          <li>Roblox has no API for place files, so Guardian audits use exports you upload.</li>
        </ul>
      </Prose>
    </>
  );
}
