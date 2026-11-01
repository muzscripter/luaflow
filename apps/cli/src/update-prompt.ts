import { resolve } from 'node:path';
import type { CliConfig } from './config.js';
import type { Choice } from './menu.js';
import { readState, writeState } from './notices.js';
import { stepPrinter, type StepOut } from './progress.js';
import type { Remote } from './remote.js';
import type { Paint } from './tui.js';
import { isNewer, manualInstall, updateCli } from './update.js';
import { CLI_VERSION } from './version.js';

/**
 * When a newer shiplua is out, the agent asks before it opens, like other agent CLIs: the exact
 * command first, then a numbered menu (1 Yes, 2 No, 3 Skip this version, 4 Don't ask again).
 * "No" asks again next time; "Skip" stays quiet until the version after that; "Don't ask again"
 * only mentions new versions in one line. Nothing is downloaded without a yes.
 */

export type UpdateChoice =
  'updated' | 'declined' | 'skipped' | 'never' | 'manual' | 'failed' | 'none';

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
    ...manualInstall(config.site).map((line) => `  ${line}`),
  ];
}

export const UPDATE_CHOICES: Choice[] = [
  { label: 'Yes, update now' },
  { label: 'No', hint: 'ask next time' },
  { label: 'Skip this version' },
  { label: "Don't ask again", hint: 'shiplua update still works' },
];

export function wantsOffer(home: string, latest: string | undefined): latest is string {
  if (!latest || !isNewer(latest, CLI_VERSION)) return false;
  const state = readState(home);
  return state.skippedCli !== latest && state.neverAskCli !== true;
}

export async function offerUpdate(input: {
  config: CliConfig;
  remote: Remote;
  latest: string;
  self: string;
  /** Shows the numbered menu; resolves with the picked index, or null for no answer. */
  choose: (choices: Choice[]) => Promise<number | null>;
  say: (text: string) => void;
  paint: Paint;
  /** Where the download bar draws; a terminal redraws it in place. */
  out?: StepOut & { isTTY?: boolean };
  /** Gets a copy of the progress lines, for the agent's repaint after a resize. */
  record?: (line: string) => void;
  /** Put before each progress line written to `out` (the agent's left margin). */
  margin?: string;
}): Promise<UpdateChoice> {
  const { config, remote, latest, self, choose, say, paint } = input;
  if (!latest || !isNewer(latest, CLI_VERSION)) return 'none';
  if (readState(config.home).neverAskCli === true) {
    say(paint.dim(`shiplua ${latest} is out · shiplua update installs it\n`));
    return 'none';
  }
  if (!wantsOffer(config.home, latest)) return 'none';
  const plan = updatePlan(config, self, latest);
  say(
    `${paint.accent('●')} ${paint.strong(`shiplua ${latest} is out`)} ${paint.dim(`(you have ${CLI_VERSION})`)}`,
  );
  if (!plan[0]?.startsWith('It runs')) {
    for (const line of plan) say(`  ${paint.dim(line)}`);
    say('');
    return 'manual';
  }
  say(`  It will run: ${paint.accent('shiplua update')}`);
  say(
    `  ${paint.dim(
      plan
        .slice(1)
        .map((line) => line.trim())
        .join(' '),
    )}`,
  );
  say('');
  say(`  ${paint.strong('Update now?')}`);
  const picked = await choose(UPDATE_CHOICES);
  if (picked === 2) {
    writeState(config.home, { skippedCli: latest });
    say(paint.dim(`  Skipped ${latest}. shiplua update installs it any time.\n`));
    return 'skipped';
  }
  if (picked === 3) {
    writeState(config.home, { neverAskCli: true });
    say(paint.dim("  Won't ask again. shiplua update installs new versions any time.\n"));
    return 'never';
  }
  if (picked !== 0) {
    say(paint.dim('  Not now. shipLua asks again next time.\n'));
    return 'declined';
  }
  const out = input.out ?? { write: (text: string) => say(text.replace(/\n$/, '')) };
  const steps = stepPrinter({
    out,
    tty: input.out?.isTTY === true,
    paint,
    version: latest,
    indent: `${input.margin ?? ''}  `,
    ...(input.record ? { record: input.record } : {}),
  });
  try {
    steps.step('Checking for updates…');
    const versions = await remote.versions();
    const line = await updateCli(config, remote, versions, self, steps);
    steps.finish();
    if (line.status === 'updated') {
      say(
        `  ${paint.ok('✓')} Done: ${CLI_VERSION} → ${versions.cli.version}. Restart shiplua to use it.\n`,
      );
      return 'updated';
    }
    say(
      line.status === 'failed'
        ? `  ${paint.warn('Update failed:')} ${line.message}\n`
        : `  ${line.message}\n`,
    );
    return line.status === 'failed' ? 'failed' : 'none';
  } catch (error) {
    steps.finish();
    say(
      `  ${paint.warn('Update failed:')} ${error instanceof Error ? error.message : String(error)}. Nothing was changed.`,
    );
    say(`  ${paint.dim('To update by hand:')}`);
    for (const line of manualInstall(config.site)) say(`    ${line}`);
    say('');
    return 'failed';
  }
}
