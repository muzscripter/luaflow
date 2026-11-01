import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Bridge } from './bridge.js';
import type { CliConfig } from './config.js';
import { applyEdit, lineDiff, type ScriptEdit } from './edits.js';
import { ToolError, type LocalTool } from './mcp-stdio.js';
import {
  detectProject,
  displayPath,
  fileForNewScript,
  loadProject,
  serverScripts,
  type Project,
} from './project-files.js';
import type { Remote } from './remote.js';
import { propose, type Change } from './studio-tools.js';
import {
  findSdkFolders,
  isNewer,
  pluginLine,
  sdkSearchSkipped,
  updateCli,
  updateSdk,
} from './update.js';
import { CLI_VERSION } from './version.js';

const READ_TIMEOUT = 20_000;

/** The plan as plan_funnel_setup returns it (the fields this CLI reads). */
export interface Plan {
  steps: {
    key: string;
    label: string;
    event: string;
    alreadyTracked: boolean;
    placements: { id: string; label: string; edits: ScriptEdit[] }[];
    snippet: string;
  }[];
  purchaseFix: { edits: ScriptEdit[] } | null;
  sdk: { state: string; version: string | null; latest: string };
  warnings: { code: string; message: string }[];
  routes: { route: string; label: string; detail: string; recommended: boolean }[];
}

export interface Choice {
  key: string;
  enabled?: boolean;
  label?: string;
  placementId?: string | null;
}

/** The edits for what the person approved, each shared edit once (same rule as shipLua). */
export function selectEdits(
  plan: Plan,
  choices: Choice[],
  includePurchaseFix = true,
): ScriptEdit[] {
  const edits: ScriptEdit[] = [];
  const seen = new Set<string>();
  const add = (list: ScriptEdit[] | undefined) => {
    for (const edit of list ?? []) {
      if (seen.has(edit.id)) continue;
      seen.add(edit.id);
      edits.push(edit);
    }
  };
  for (const step of plan.steps) {
    const choice = choices.find((candidate) => candidate.key === step.key);
    if (choice?.enabled === false || step.alreadyTracked) continue;
    const placement = choice?.placementId
      ? step.placements.find((candidate) => candidate.id === choice.placementId)
      : step.placements[0];
    add(placement?.edits);
  }
  if (includePurchaseFix) add(plan.purchaseFix?.edits);
  return edits;
}

/** Edits as Studio changes for the plugin's apply_changes. */
export function editsAsChanges(edits: ScriptEdit[]): Change[] {
  return edits.map((edit): Change => {
    if (edit.op === 'create_script') {
      return {
        op: 'create_script',
        parentPath: edit.parentPath ?? 'ServerScriptService',
        name: edit.name ?? 'shipLuaScript',
        className: edit.className ?? 'Script',
        source: edit.text,
      };
    }
    if (edit.op === 'prepend') return { op: 'prepend', path: edit.scriptPath, text: edit.text };
    return {
      op: 'insert_after',
      path: edit.scriptPath,
      anchor: edit.anchor ?? '',
      text: edit.text,
    };
  });
}

export interface FilePatch {
  file: string;
  before: string;
  after: string;
  created: boolean;
}

/** Applies all edits in memory first; any edit that no longer fits stops the whole change. */
export function patchFiles(project: Project, edits: ScriptEdit[]): FilePatch[] {
  const patches = new Map<string, FilePatch>();
  for (const edit of edits) {
    let file: string | null;
    if (edit.op === 'create_script') {
      file = fileForNewScript(
        project,
        edit.parentPath ?? '',
        edit.name ?? '',
        edit.className ?? 'Script',
      );
      if (!file) {
        throw new ToolError(
          `${edit.parentPath} is not mapped to a folder in ${displayPath(project, project.file)}, so ${edit.name} has nowhere to go. Add it by hand: ${edit.summary}`,
        );
      }
      if (existsSync(file) && !patches.has(file)) {
        throw new ToolError(`${displayPath(project, file)} already exists. Nothing was changed.`);
      }
    } else {
      file = project.scripts.find((script) => script.path === edit.scriptPath)?.file ?? null;
      if (!file)
        throw new ToolError(`${edit.scriptPath} is not in the project files. Nothing was changed.`);
    }
    const current = patches.get(file) ?? {
      file,
      before: edit.op === 'create_script' ? '' : readFileSync(file, 'utf8'),
      after: edit.op === 'create_script' ? '' : readFileSync(file, 'utf8'),
      created: edit.op === 'create_script',
    };
    const next = applyEdit(current.after, edit);
    if (next === null) {
      throw new ToolError(
        `${displayPath(project, file)} changed since the plan ("${edit.summary}"). Nothing was changed; plan again.`,
      );
    }
    patches.set(file, { ...current, after: next });
  }
  return [...patches.values()];
}

/** Writes the patches after copying every changed file into a backup folder. */
export function writePatches(config: CliConfig, patches: FilePatch[]): string {
  const backup = join(config.home, 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(backup, { recursive: true });
  const manifest: { file: string; created: boolean; copy: string | null }[] = [];
  patches.forEach((patch, index) => {
    let copy: string | null = null;
    if (!patch.created) {
      copy = join(backup, `${index}.luau`);
      copyFileSync(patch.file, copy);
    }
    manifest.push({ file: patch.file, created: patch.created, copy });
  });
  writeFileSync(join(backup, 'manifest.json'), JSON.stringify(manifest, null, 2));
  for (const patch of patches) {
    mkdirSync(dirname(patch.file), { recursive: true });
    writeFileSync(patch.file, patch.after);
  }
  return backup;
}

interface State {
  route: 'files' | 'studio' | null;
  plan: Plan | null;
  projectId: string | null;
}

export function setupTools(
  config: CliConfig,
  bridge: Bridge,
  remote: Remote,
  root: string,
): LocalTool[] {
  const state: State = { route: null, plan: null, projectId: null };

  const pickRoute = (wanted: unknown): 'files' | 'studio' => {
    const files = detectProject(root);
    if (wanted === 'files' || (wanted !== 'studio' && files.projectFile)) {
      if (!files.projectFile)
        throw new ToolError(
          `No default.project.json in ${root}. Run from the project folder or use route "studio".`,
        );
      return 'files';
    }
    if (!bridge.connected) {
      throw new ToolError(
        'No project files here and the shipLua plugin is not connected. Connect it (Studio › shipLua › Agents › Connect AI tools), run this from your Rojo project folder, or follow the copy-paste steps in the shipLua plugin (type /funnels there).',
      );
    }
    return 'studio';
  };

  const requirePlan = (): Plan => {
    if (!state.plan) throw new ToolError('Call setup_funnel_plan first.');
    return state.plan;
  };

  return [
    {
      name: 'setup_funnel_plan',
      title: 'Plan funnel setup',
      description:
        'Step 1 of funnel setup. Picks the route (project files when default.project.json is here, since Studio edits would be overwritten by the sync; otherwise the open Studio place through the plugin), reads the server scripts and returns the proposed steps (join, core action, first reward, first purchase, day-1 return), where each would be counted, warnings, and the next question to ask. Show the steps as a short list and let the person approve or edit them before anything else.',
      inputSchema: {
        type: 'object',
        properties: {
          route: { type: 'string', enum: ['auto', 'files', 'studio'] },
          projectId: { type: 'string' },
        },
        additionalProperties: false,
      },
      readOnly: true,
      run: async (args) => {
        const route = pickRoute(args.route);
        let plan: Plan;
        if (route === 'files') {
          const signals = detectProject(root);
          const project = loadProject(root, signals.projectFile ?? '');
          const projectId = await remote.projectId(
            typeof args.projectId === 'string' ? args.projectId : null,
          );
          const result = await remote.callTool('plan_funnel_setup', {
            projectId,
            scripts: serverScripts(project).slice(0, 300),
            signals: {
              pluginConnected: bridge.connected,
              fileSync: signals.fileSync,
              wally: signals.wally,
              agentConnected: true,
            },
          });
          plan = result.plan as Plan;
          state.projectId = projectId;
        } else {
          plan = (await bridge.call('funnel_plan', {}, 60_000)) as Plan;
        }
        state.route = route;
        state.plan = plan;
        return {
          route,
          why:
            route === 'files'
              ? 'This folder has project files, so the code is changed in the files and synced to Studio.'
              : 'The place is open in Studio with the shipLua plugin, so the plugin shows each change and applies it after approval.',
          steps: plan.steps.map((step) => ({
            key: step.key,
            label: step.label,
            event: step.event,
            alreadyTracked: step.alreadyTracked,
            where: step.placements.map((p) => ({ placementId: p.id, label: p.label })),
            needsManualPlacement: !step.alreadyTracked && step.placements.length === 0,
            snippet:
              step.placements.length === 0 && !step.alreadyTracked ? step.snippet : undefined,
          })),
          sdk: plan.sdk,
          warnings: plan.warnings,
          nextQuestion:
            plan.sdk.state === 'missing' || plan.sdk.state === 'outdated'
              ? 'The shipLua SDK is ' +
                (plan.sdk.state === 'missing' ? 'not installed' : 'out of date') +
                '. Install it first? (run_update)'
              : 'Do these steps look right? You can drop or rename any of them.',
        };
      },
    },
    {
      name: 'setup_funnel_preview',
      title: 'Preview funnel code',
      description:
        'Step 2. The exact changes for the steps the person approved, as diffs. Show them to the person, then ask "Want me to add the tracking code? You\'ll approve it first."',
      inputSchema: {
        type: 'object',
        properties: {
          choices: { type: 'array', items: { type: 'object' } },
          includePurchaseFix: { type: 'boolean' },
        },
        additionalProperties: false,
      },
      readOnly: true,
      run: (args) => {
        const plan = requirePlan();
        const edits = selectEdits(
          plan,
          (args.choices as Choice[] | undefined) ?? [],
          args.includePurchaseFix !== false,
        );
        if (state.route === 'files') {
          const project = loadProject(root, detectProject(root).projectFile ?? '');
          return Promise.resolve({
            changes: patchFiles(project, edits).map((patch) => ({
              file: displayPath(project, patch.file),
              created: patch.created,
              diff: lineDiff(patch.before, patch.after),
            })),
          });
        }
        return Promise.resolve({
          changes: edits.map((edit) => ({
            script: edit.scriptPath,
            what: edit.summary,
            adds: edit.text,
          })),
        });
      },
    },
    {
      name: 'setup_funnel_apply',
      title: 'Add funnel code',
      description:
        'Step 3, only after the person said yes to the preview: set approvedByPerson true. Files: writes all changes or none, with a backup in ~/.shiplua/backups. Studio: the shipLua panel shows the same diff and the person approves it there too (one Ctrl+Z undoes it); if it is still waiting, call get_change_status with the batchId.',
      inputSchema: {
        type: 'object',
        properties: {
          choices: { type: 'array', items: { type: 'object' } },
          includePurchaseFix: { type: 'boolean' },
          approvedByPerson: { type: 'boolean' },
        },
        required: ['approvedByPerson'],
        additionalProperties: false,
      },
      readOnly: false,
      run: async (args) => {
        if (args.approvedByPerson !== true) {
          throw new ToolError('Show the person the preview and ask first. Nothing was changed.');
        }
        const plan = requirePlan();
        const edits = selectEdits(
          plan,
          (args.choices as Choice[] | undefined) ?? [],
          args.includePurchaseFix !== false,
        );
        if (edits.length === 0)
          return { status: 'nothing_to_add', message: 'Every approved step is already tracked.' };
        if (state.route === 'files') {
          const project = loadProject(root, detectProject(root).projectFile ?? '');
          const patches = patchFiles(project, edits);
          const backup = writePatches(config, patches);
          return {
            status: 'applied',
            files: patches.map((patch) => displayPath(project, patch.file)),
            backup,
            next: 'Sync to Studio (rojo serve or your sync tool), then call setup_funnel_save.',
          };
        }
        return propose(bridge, {
          summary: 'Add funnel tracking',
          changes: editsAsChanges(edits),
          forceApproval: true,
          activity: 'funnel_code_applied',
        });
      },
    },
    {
      name: 'setup_funnel_save',
      title: 'Save the funnel',
      description:
        'Step 4. Saves the approved steps as a funnel on the shipLua dashboard (visible straight away) and returns its link.',
      inputSchema: {
        type: 'object',
        properties: {
          steps: { type: 'array', items: { type: 'object' } },
          name: { type: 'string' },
        },
        required: ['steps'],
        additionalProperties: false,
      },
      readOnly: false,
      run: async (args) => {
        const steps = args.steps as { key: string; label?: string }[];
        if (!Array.isArray(steps) || steps.length < 2)
          throw new ToolError('Save at least two steps.');
        const name = typeof args.name === 'string' ? args.name : 'New player journey';
        if (state.route === 'files') {
          const projectId = state.projectId ?? (await remote.projectId());
          return remote.callTool('save_setup_funnel', { projectId, steps, name });
        }
        return bridge.call('funnel_save', { steps, name }, 30_000);
      },
    },
    {
      name: 'setup_funnel_status',
      title: 'Funnel status',
      description:
        'Step 5. "waiting" until the first events arrive (say "waiting for first events" and how to get one: publish, join once), then "partial" or "live".',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      readOnly: true,
      run: async () => {
        if (state.route === 'files') {
          const projectId = state.projectId ?? (await remote.projectId());
          return remote.callTool('get_funnel_setup_status', { projectId });
        }
        return bridge.call('funnel_status', {}, 30_000);
      },
    },
    {
      name: 'setup_guide',
      title: 'Guided setup',
      description:
        'The guided setup for the open game, in order: connect it to shipLua, check the plan has room, install or update the SDK, set up funnels, draft a first A/B test. Each step has a status, one sentence to say to the person before you act, and the tool that does it here. Narrate the step, do the "current" one, then call this again. Every change is shown to the person and applied only after they approve.',
      inputSchema: {
        type: 'object',
        properties: { projectId: { type: 'string' } },
        additionalProperties: false,
      },
      readOnly: true,
      run: async (args) => {
        if (bridge.connected) return bridge.call('setup_guide', {}, 30_000);
        const projectId = await remote.projectId(
          typeof args.projectId === 'string' ? args.projectId : null,
        );
        return remote.callTool('get_setup_guide', { projectId });
      },
    },
    {
      name: 'check_update',
      title: 'Check for updates',
      description:
        'Installed versus latest shipLua Studio plugin, SDK and CLI. When something is out, ask first ("shipLua plugin vX is out, update now?"), then call run_update. The Studio plugin is installed from its link and needs a Studio restart.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      readOnly: true,
      run: async () => {
        const versions = await remote.versions();
        const plugin = bridge.state().version;
        let sdk: string | null = sdkSearchSkipped(root)
          ? null
          : (findSdkFolders(root)[0]?.version ?? null);
        if (!sdk && bridge.connected) {
          sdk =
            ((await bridge.call('sdk_version', {}, READ_TIMEOUT)) as { version?: string | null })
              .version ?? null;
        }
        const rows = [
          { name: 'studio_plugin', installed: plugin, latest: versions.plugin.version },
          { name: 'sdk', installed: sdk, latest: versions.sdk.version },
          { name: 'cli', installed: CLI_VERSION, latest: versions.cli.version },
        ].map((row) => ({
          ...row,
          updateAvailable: row.installed !== null && isNewer(row.latest, row.installed),
        }));
        const out = rows.filter((row) => row.updateAvailable);
        return {
          components: rows,
          ask:
            out.length === 0
              ? null
              : out
                  .map((row) =>
                    row.name === 'studio_plugin'
                      ? `shipLua plugin v${row.latest} is out. Install it from ${versions.plugin.download} and restart Studio?`
                      : `shipLua ${row.name === 'sdk' ? 'SDK' : 'CLI'} v${row.latest} is out. Update now?`,
                  )
                  .join(' '),
          pluginInstall: {
            link: versions.plugin.download,
            windows: versions.plugin.windows,
            mac: versions.plugin.mac,
            note: 'Restart Roblox Studio after installing.',
          },
        };
      },
    },
    {
      name: 'run_update',
      title: 'Update shipLua',
      description:
        'Only after the person said yes. Updates the SDK in this project folder (wally.toml or ShipLua files), installs or updates the SDK in the open Studio place through the plugin (the person approves it there), and updates this CLI. Running it again when everything is current changes nothing. The Studio plugin is reported with its install link.',
      inputSchema: {
        type: 'object',
        properties: { approvedByPerson: { type: 'boolean' } },
        required: ['approvedByPerson'],
        additionalProperties: false,
      },
      readOnly: false,
      run: async (args) => {
        if (args.approvedByPerson !== true)
          throw new ToolError('Ask the person first. Nothing was changed.');
        const versions = await remote.versions();
        const lines = await updateSdk(root, remote, versions);
        if (bridge.connected && lines.every((line) => line.status === 'not_found')) {
          lines.splice(0, lines.length, {
            component: 'sdk',
            status: 'updated',
            message: JSON.stringify(await bridge.call('sdk_install', { waitMs: 45_000 }, 60_000)),
          });
        }
        lines.push(await updateCli(config, remote, versions, process.argv[1] ?? ''));
        lines.push(pluginLine(versions, bridge.state().version));
        return { lines };
      },
    },
  ];
}
