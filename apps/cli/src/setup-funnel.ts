import { createInterface, type Interface } from 'node:readline/promises';
import { join } from 'node:path';
import type { CliConfig } from './config.js';
import { lineDiff } from './edits.js';
import { say, warn } from './output.js';
import { detectProject, displayPath, loadProject, serverScripts } from './project-files.js';
import type { Remote } from './remote.js';
import { patchFiles, selectEdits, writePatches, type Choice, type Plan } from './setup-tools.js';
import { updateSdk, writeSdk } from './update.js';

/**
 * `shiplua setup funnel` in a Rojo/Argon project folder: one question at a time, the recommended
 * answer in capitals, every change shown before anything is written.
 */

async function ask(rl: Interface, question: string, recommended: boolean): Promise<boolean> {
  const answer = (await rl.question(`${question} ${recommended ? '[Y/n]' : '[y/N]'} `))
    .trim()
    .toLowerCase();
  if (answer === '') return recommended;
  return answer.startsWith('y');
}

export async function setupFunnel(
  config: CliConfig,
  remote: Remote,
  root: string,
): Promise<number> {
  const signals = detectProject(root);
  if (!signals.projectFile) {
    warn(
      'No default.project.json here. Run this in your Rojo or Argon project folder, or set up funnels in Studio with the shipLua plugin (Funnels tab).',
    );
    return 1;
  }
  const project = loadProject(root, signals.projectFile);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const projectId = await remote.projectId();
    say(
      `Reading ${project.scripts.length} scripts from ${displayPath(project, signals.projectFile)}…`,
    );
    const result = await remote.callTool('plan_funnel_setup', {
      projectId,
      scripts: serverScripts(project).slice(0, 300),
      signals: {
        pluginConnected: false,
        fileSync: signals.fileSync,
        wally: signals.wally,
        agentConnected: false,
      },
    });
    const plan = result.plan as Plan;
    for (const warning of plan.warnings.filter((w) => w.code !== 'file_synced'))
      say(`! ${warning.message}`);

    if (
      plan.sdk.state === 'outdated' &&
      (await ask(rl, `Update the shipLua SDK to ${plan.sdk.latest} first?`, true))
    ) {
      for (const line of await updateSdk(root, remote, await remote.versions()))
        say(`  ${line.message}`);
    } else if (plan.sdk.state === 'missing') {
      const dir = project.folders.get('ServerScriptService');
      if (
        dir &&
        (await ask(rl, `Add the shipLua SDK to ${displayPath(project, dir)}/ShipLua first?`, true))
      ) {
        const sdk = await remote.sdkFiles();
        say(
          `  Added ${writeSdk(join(dir, 'ShipLua'), sdk.files)} SDK files (${sdk.version}). Finish setup with your ingest key: ${config.site}/docs/install-sdk`,
        );
      }
    }

    say('\nshipLua suggests these funnel steps:');
    plan.steps.forEach((step, index) => {
      const where = step.alreadyTracked
        ? 'already tracked'
        : (step.placements[0]?.label ?? 'no safe spot found: you place one line');
      say(`  ${index + 1}. ${step.label} (${step.event}): ${where}`);
    });
    const choices: Choice[] = [];
    if (!(await ask(rl, 'Keep all of these steps?', true))) {
      for (const step of plan.steps) {
        choices.push({ key: step.key, enabled: await ask(rl, `  Keep "${step.label}"?`, true) });
      }
    }
    for (const step of plan.steps) {
      const choice = choices.find((c) => c.key === step.key);
      if (choice?.enabled === false || step.placements.length < 2) continue;
      say(`Where should "${step.label}" be counted?`);
      step.placements.forEach((p, i) =>
        say(`  ${i + 1}. ${p.label}${i === 0 ? ' (recommended)' : ''}`),
      );
      const picked = Number((await rl.question('Number [1]: ')).trim() || '1');
      const placement = step.placements[Math.min(Math.max(picked, 1), step.placements.length) - 1];
      if (choice) choice.placementId = placement?.id ?? null;
      else choices.push({ key: step.key, enabled: true, placementId: placement?.id ?? null });
    }

    const edits = selectEdits(plan, choices);
    if (edits.length === 0) {
      say('Every step you kept is already tracked.');
    } else {
      const patches = patchFiles(project, edits);
      say('\nThese changes would be made:');
      for (const patch of patches) {
        say(`\n${patch.created ? 'new file' : 'edit'} ${displayPath(project, patch.file)}`);
        say(lineDiff(patch.before, patch.after));
      }
      if (!(await ask(rl, '\nWant me to add the tracking code?', false))) {
        say('Nothing was changed.');
        return 0;
      }
      const backup = writePatches(config, patches);
      say(`Done. A copy of every changed file is in ${backup}.`);
    }
    for (const step of plan.steps.filter((s) => s.placements.length === 0 && !s.alreadyTracked)) {
      say(`\nPlace "${step.label}" yourself:\n${step.snippet}`);
    }

    const kept = plan.steps.filter(
      (step) => choices.find((c) => c.key === step.key)?.enabled !== false,
    );
    const saved = await remote.callTool('save_setup_funnel', {
      projectId,
      steps: kept.map((step) => ({ key: step.key })),
    });
    say(`\nThe funnel is on your dashboard: ${String(saved.dashboardUrl)}`);
    const status = await remote.callTool('get_funnel_setup_status', { projectId });
    say(String(status.message));
    return 0;
  } finally {
    rl.close();
  }
}
