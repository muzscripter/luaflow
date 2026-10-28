import type { Metadata } from 'next';
import Link from 'next/link';
import { CodeBlock } from '@/components/site/code-block';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Install the SDK' };

const QUICK_START = `-- ServerScriptService/Analytics.server.luau
local ShipLua = require(game:GetService("ServerScriptService").shipLua)

ShipLua.Init({ Build = "1.0.0" })

game.Players.PlayerAdded:Connect(function(player)
	local coins = ShipLua:GetConfig(player, "StartingCoins", 100)
	ShipLua:TrackResource(player, "Source", "Coins", coins, "Reward", "Starter")
end)`;

const WALLY = `[server-dependencies]
shipLua = "shiplua/shiplua@0.2.0"`;

const ROJO = `{
  "ServerScriptService": {
    "ShipLua": { "$path": "Packages/ShipLua" }
  }
}`;

export default function InstallSdk() {
  return (
    <>
      <PageHeader
        eyebrow="Analytics SDK"
        title="Install the SDK"
        lead="One server ModuleScript, one secret, one line to start. Sessions and game pass purchases are tracked for you."
      />
      <Prose className="mt-10">
        <h2>1. Add the module</h2>
        <p>
          The module must live somewhere only the server can see, such as{' '}
          <code>ServerScriptService</code>. Pick the way you already work:
        </p>
        <ul>
          <li>
            <strong>Model file</strong>: download it from your experience&apos;s{' '}
            <strong>Integration</strong> page in shipLua (the API address is filled in) and drag it
            into <code>ServerScriptService</code>.
          </li>
          <li>
            <strong>Wally</strong>: add shipLua to your server dependencies and run{' '}
            <code>wally install</code>. The package goes live on the Wally index with the first
            public SDK release; until then use the model or Rojo.
          </li>
          <li>
            <strong>Rojo</strong>: map the SDK folder into <code>ServerScriptService</code>.
          </li>
        </ul>
        <CodeBlock label="wally.toml" code={WALLY} />
        <CodeBlock label="default.project.json (excerpt)" code={ROJO} />
        <p>
          Then turn on <strong>Allow HTTP Requests</strong> under Experience Settings &gt; Security.
        </p>

        <h2>2. Store the key as a secret</h2>
        <ol>
          <li>
            In shipLua, open the experience, then <strong>Integration &gt; Keys</strong>. Create a
            LIVE key for real servers and a TEST key for Studio.
          </li>
          <li>
            In the Creator Hub, open the experience, then{' '}
            <strong>Secrets &gt; Create Secret</strong>. Name it <code>ShipLuaIngestKey</code>,
            paste the LIVE key and limit the domain to your shipLua API host.
          </li>
          <li>
            For Studio, add a local secret with the same name and the TEST key. Test events show in
            the live debugger but never in your charts.
          </li>
        </ol>
        <Callout title="Keys can only send events" tone="warn">
          An ingest key can add events to one experience and nothing else. Still keep it out of
          scripts: anyone who can edit the place can read a script. Revoke a leaked key on the Keys
          tab and make a new one.
        </Callout>

        <h2>3. Start it</h2>
        <CodeBlock label="Server Script" code={QUICK_START} />
        <p>
          Play in Studio. The Integration page moves from “Waiting for first event” to “Receiving
          test events” within a few seconds. Publish with the LIVE secret and it shows “Receiving
          events”.
        </p>

        <h2>Options</h2>
        <p>
          <code>Endpoint</code>, <code>Build</code>, <code>Debug</code>, <code>TrackErrors</code>,{' '}
          <code>TrackPerformance</code>, <code>AutoTrackSessions</code>,{' '}
          <code>AutoTrackGamePasses</code>, <code>RemoteConfig</code>, <code>FlushSeconds</code>,{' '}
          <code>MaxQueueSize</code> and <code>ShutdownBudgetSeconds</code>. Next:{' '}
          <Link href="/docs/track-events">Track events</Link>.
        </p>
      </Prose>
    </>
  );
}
