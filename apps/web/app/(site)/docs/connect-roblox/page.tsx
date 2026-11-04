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
            tokens envelope-encrypted with the same key service as two-factor authentication, bound
            to your studio, and deletes them when you disconnect.
          </li>
        </ul>

        <h2>Steps</h2>
        <ol>
          <li>
            In shipLua, open <strong>Integrations</strong>, choose <strong>Add a game</strong>, then{' '}
            <strong>Pick it on Roblox</strong> and <strong>Connect with Roblox</strong>.
          </li>
          <li>
            On Roblox’s permission screen, select each experience you want shipLua to read and leave{' '}
            <strong>Read analytics</strong> on. That is the scope{' '}
            <code>universe.analytics:read</code>. A linked account that skipped the experience, or
            that was not given that scope, cannot read its analytics.
          </li>
          <li>
            Back in shipLua, link each experience to its Roblox universe. Insights and game health
            start filling in within an hour; Roblox data is daily.
          </li>
        </ol>
        <p>
          Teams that manage keys on the Creator Hub can paste a read-only Open Cloud API key
          instead. See <Link href="/docs/integrations">Integrations</Link>.
        </p>

        <Callout title="Never your password or cookie">
          shipLua never asks for your Roblox password or <code>.ROBLOSECURITY</code> cookie. Anyone
          who asks for them is not shipLua.
        </Callout>

        <h2>If it says analytics were not granted</h2>
        <p>
          A message like “is linked but was not given permission to read analytics” means the Roblox
          account is connected and the experience was not included, or Read analytics was left off.
          Choose <strong>Reconnect Roblox</strong>. shipLua asks again for{' '}
          <code>universe.analytics:read</code> and Roblox shows the permission screen. Select this
          experience and leave Read analytics on.
        </p>
        <p>
          If that permission is not offered, the account cannot manage the experience. An owner can
          create an Open Cloud API key with <code>universe.analytics:read</code> for only this
          experience (some keys list it as <code>universe-analytics:read</code>) and add the key on
          Integrations.
        </p>

        <h2>Limits worth knowing</h2>
        <ul>
          <li>
            Roblox OAuth for third-party apps is in beta. Until Roblox finishes reviewing the
            shipLua app, OAuth connections stay in a private 10-user cap (see{' '}
            <Link href="/security">Security</Link>).
          </li>
          <li>
            Roblox keeps 28 days of some health metrics, and the latest day can be marked projected
            until Roblox finalizes it.
          </li>
          <li>
            Roblox has no API for place files, so code reviews run from the shipLua plugin in
            Studio.
          </li>
        </ul>
      </Prose>
    </>
  );
}
