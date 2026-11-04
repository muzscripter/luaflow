import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('docs');

export default function DocsHome() {
  return (
    <>
      <PageHeader
        eyebrow="Getting started"
        title="Set up shipLua in about ten minutes"
        lead="Five steps from an empty workspace to live numbers, tests and an assistant that knows your game."
      />
      <Prose className="mt-10">
        <ol>
          <li>
            <Link href="/signup">Create a workspace</Link> for your studio and add an experience
            with the name players know it by.
          </li>
          <li>
            <Link href="/docs/connect-roblox">Connect Roblox</Link> to read Roblox&apos;s own
            analytics: daily players, retention, revenue and crash rate. Signing in with Roblox is
            not enough on its own.
          </li>
          <li>
            <Link href="/docs/install-sdk">Install the shipLua SDK</Link> in your game. Open the
            experience in shipLua, go to <strong>Integration</strong>, make a test key and play in
            Studio. The page turns green when the first event arrives.
          </li>
          <li>
            <Link href="/docs/track-events">Track what matters</Link>: tutorial steps, purchases,
            level ups and errors. <Link href="/docs/funnels">Funnels</Link>, retention and
            monetization fill in from these events.
          </li>
          <li>
            <Link href="/docs/ab-testing">Run an A/B test</Link> or change a value for everyone with
            a <Link href="/docs/remote-configs">remote config</Link>, without publishing a new place
            version.
          </li>
          <li>
            <Link href="/docs/update-planner">Use Update plans</Link>: what to put in it, a lead-up
            event, and when your players are on to ship it.
          </li>
        </ol>

        <h2>Two kinds of numbers</h2>
        <p>
          <strong>Roblox analytics</strong> come from Roblox&apos;s Analytics Query API. They are
          daily, cover every player and can be marked projected for the latest day.{' '}
          <strong>shipLua SDK</strong> numbers come from events your servers send. They arrive in
          seconds and cover what you choose to track. Every chart says which source it uses, and
          shipLua never adds the two together.
        </p>

        <Callout title="Let the assistant walk you through it">
          Inside shipLua, open <Link href="/docs/agents">Agent</Link> and ask “Help me set up the
          shipLua SDK for this experience”. It checks what is connected, tells you the next step and
          drafts tasks for anything left. It never changes your game or publishes anything on its
          own.
        </Callout>

        <h2>Already running code reviews?</h2>
        <p>
          Code reviews run from the shipLua plugin in Roblox Studio. Start with{' '}
          <Link href="/docs/first-audit">Your first code review</Link>.
        </p>
      </Prose>
    </>
  );
}
