import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Integrations' };

export default function IntegrationsDocs() {
  return (
    <>
      <PageHeader
        eyebrow="Start here"
        title="Integrations"
        lead="Give shipLua read-only access to your games’ Roblox data. Signing in with Roblox is a separate step."
      />
      <Prose className="mt-10">
        <p>
          <strong>Sign in with Roblox</strong> only proves who you are.{' '}
          <strong>Integrations</strong> is where the studio connects Roblox so shipLua can read
          experiences, analytics and products. Each shipLua account has one Roblox account for
          sign-in, set in Account settings. Connecting again, or connecting a group owner, does not
          change how you sign in. <Link href="/docs/connect-roblox">Connect Roblox</Link> has the
          longer version of that split.
        </p>

        <h2>Connect with Roblox</h2>
        <ol>
          <li>
            Open <strong>Integrations</strong>, choose <strong>Add a game</strong>, then{' '}
            <strong>Pick it on Roblox</strong> and <strong>Connect with Roblox</strong>.
          </li>
          <li>
            On roblox.com, pick the experiences shipLua may read, leave{' '}
            <strong>Read analytics</strong> on, and approve. You come straight back.
          </li>
          <li>
            Those experiences are linked. Any that are not in shipLua yet can be added from the same
            page. Roblox analytics are daily.
          </li>
        </ol>
        <p>
          Go through Roblox again with the same account to change which experiences shipLua may
          read. You can remove access from Roblox or from this page.
        </p>

        <h2>Open Cloud API key</h2>
        <p>
          Teams that manage keys on the Creator Hub can paste a read-only key instead, with a name
          and an optional experience. shipLua stores it encrypted for the studio. Roblox expires a
          key after 60 days unused.
        </p>

        <h2>One experience</h2>
        <p>
          Inside a game, <strong>Integration</strong> is the three sources for that game: Roblox
          analytics, the Studio plugin, and the shipLua SDK for your own events. The SDK is what
          fills <Link href="/docs/funnels">funnels</Link>. Install it from{' '}
          <Link href="/docs/install-sdk">Install the SDK</Link>.
        </p>

        <h2>Credentials and services</h2>
        <p>
          <strong>Credentials and services</strong> lists each connection and each server service
          (such as email, AI and payments), what it is for, and whether it is working. Secret values
          are not shown.
        </p>

        <Callout title="Never your password or cookie">
          shipLua never asks for your Roblox password or <code>.ROBLOSECURITY</code> cookie. Anyone
          who asks for them is not shipLua. Roblox OAuth for third-party apps is in beta, and an
          unpublished app is capped at 10 users until Roblox reviews it.
        </Callout>
      </Prose>
    </>
  );
}
