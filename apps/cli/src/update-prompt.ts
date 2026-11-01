import { resolve } from 'node:path';
import type { CliConfig } from './config.js';
import { readState, writeState } from './notices.js';
import type { Remote } from './remote.js';
import type { Paint } from './tui.js';
import { isNewer, updateCli } from './update.js';
import { CLI_VERSION } from './version.js';

/**
 * When a newer shiplua is out, the agent asks before it opens: what it will run, then
 * Yes / No / Skip this version. "No" asks again next time; "Skip" stays quiet until the
 * version after that. Nothing is downloaded without a yes.
 */

export type UpdateChoice = 'updated' | 'declined' | 'skipped' | 'manual' | 'failed' | 'none';

/** What the update runs, in words a person can check: the installer copy, or a reinstall. */
export function updatePlan(config: CliConfig, self: string, latest: string): string[] {
  const installed = resolve(self);
  if (installed.startsWith(resolve(config.home))) {
    return [
      `It runs: shiplua update`,
      `  downloads shiplua ${latest} from ${config.site}, checks its SHA-256,`,
      `  then replaces ${installed}`,
    ];
  }
  return [
    'This copy was not installed by the shipLua installer, so update it yourself with:',
    ...(process.platform === 'win32'
      ? [
          `  irm ${config.site}/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1`,
          `  powershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1`,
        ]
      : [`  curl -fsSL ${config.site}/cli/install.sh | sh`]),
  ];
}

export function wantsOffer(home: string, latest: string | undefined): latest is string {
  return !!latest && isNewer(latest, CLI_VERSION) && readState(home).skippedCli !== latest;
}

export async function offerUpdate(input: {
  config: CliConfig;
  remote: Remote;
  latest: string;
  self: string;
  ask: (question: string) => Promise<string>;
  say: (text: string) => void;
  paint: Paint;
}): Promise<UpdateChoice> {
  const { config, remote, latest, self, ask, say, paint } = input;
  if (!wantsOffer(config.home, latest)) return 'none';
  const plan = updatePlan(config, self, latest);
  say(
    `${paint.accent('●')} ${paint.strong(`shiplua ${latest} is out`)} ${paint.dim(`(you have ${CLI_VERSION})`)}`,
  );
  for (const line of plan) say(`  ${paint.dim(line)}`);
  if (!plan[0]?.startsWith('It runs')) {
    say('');
    return 'manual';
  }
  const answer = (
    await ask(
      `  Update now? ${paint.accent('[y]')} yes  ${paint.dim('[n] not now  [s] skip this version')} `,
    )
  )
    .trim()
    .toLowerCase();
  if (answer === 's' || answer === 'skip') {
    writeState(config.home, { skippedCli: latest });
    say(paint.dim(`  Skipped ${latest}. shiplua update installs it any time.\n`));
    return 'skipped';
  }
  if (answer !== 'y' && answer !== 'yes') {
    say(paint.dim('  Not now. shipLua asks again next time.\n'));
    return 'declined';
  }
  try {
    const versions = await remote.versions();
    say(`  ${paint.dim('Updating…')}`);
    const line = await updateCli(config, remote, versions, self, (step) =>
      say(`  ${paint.dim(step)}`),
    );
    if (line.status === 'updated') {
      say(
        `  ${paint.ok('✓')} ${line.message.replace(/ Restart.*$/, '')} Restart shiplua to use it.\n`,
      );
      return 'updated';
    }
    say(`  ${line.message}\n`);
    return line.status === 'failed' ? 'failed' : 'none';
  } catch (error) {
    say(
      `  ${paint.warn('Update failed:')} ${error instanceof Error ? error.message : String(error)}. Nothing was changed.\n`,
    );
    return 'failed';
  }
}
