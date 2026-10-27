import type { Metadata } from 'next';
import { CodeBlock } from '@/components/site/code-block';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Remote configs' };

const CODE = `local multiplier = ShipLua:GetConfig(player, "CoinMultiplier", 1)
local eventOn = ShipLua:GetConfig(player, "HalloweenEvent", false)`;

export default function RemoteConfigs() {
  return (
    <>
      <PageHeader
        eyebrow="Optimize"
        title="Remote configs"
        lead="Change gameplay values from ShipLua, for everyone or for a segment, without publishing a new place version."
      />
      <Prose className="mt-10">
        <CodeBlock label="Server Script" code={CODE} />
        <ul>
          <li>
            A config has a key, a type (true/false, number, text or JSON), a default and optional
            limits such as a minimum and maximum.
          </li>
          <li>
            Rules target a segment, a share of players or a time window. The first matching rule
            wins, in the order you set.
          </li>
          <li>
            Servers check for changes about once a minute. The default you pass in code is used
            until ShipLua answers.
          </li>
          <li>
            Every publish is a new version you can roll back to, and every change is recorded with
            who made it.
          </li>
        </ul>
        <Callout title="Not for secrets" tone="warn">
          Config values reach your game servers. Never store passwords, keys or anything private in
          them.
        </Callout>
      </Prose>
    </>
  );
}
