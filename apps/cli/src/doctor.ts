import { isNewer } from './update.js';
import { CLI_VERSION } from './version.js';

/**
 * `shiplua doctor` and /doctor: one line per thing shipLua needs, with the fix when it fails.
 * Each check is independent; one that throws becomes a failed line, never a crash.
 */

export interface DoctorLine {
  name: string;
  ok: boolean | null;
  detail: string;
  fix?: string;
}

export interface DoctorDeps {
  signedIn: () => Promise<{ plan: string; allowed: boolean; reason: string | null }>;
  latest: () => Promise<string>;
  /** The plugin bridge: listening port and whether the plugin polls it. Null without one. */
  bridge: () => { listening: boolean; port: number; pluginConnected: boolean; code: string } | null;
  /** Roblox Studio MCP: its tool count, or null when it is not running. */
  studioMcp: () => number | null;
  sdk: () => { found: boolean; detail: string };
  nodeVersion?: string;
}

const MIN_NODE = 20;

type Check = () => Promise<DoctorLine>;

const check =
  (name: string, run: () => Promise<Omit<DoctorLine, 'name'>> | Omit<DoctorLine, 'name'>): Check =>
  async () => {
    try {
      return { name, ...(await run()) };
    } catch (error) {
      return { name, ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
  };

/** Runs the checks in order (the SDK check uses what the site check learned). */
export async function runDoctor(deps: DoctorDeps): Promise<DoctorLine[]> {
  const node = (deps.nodeVersion ?? process.versions.node).split('.')[0];
  const checks: Check[] = [
    check('Node.js', () =>
      Number(node) >= MIN_NODE
        ? { ok: true, detail: `v${deps.nodeVersion ?? process.versions.node}` }
        : {
            ok: false,
            detail: `v${deps.nodeVersion ?? process.versions.node} is too old`,
            fix: `Install Node.js ${MIN_NODE} or newer from nodejs.org`,
          },
    ),
    check('shipLua site', async () => {
      const latest = await deps.latest();
      return isNewer(latest, CLI_VERSION)
        ? {
            ok: false,
            detail: `reachable · CLI ${CLI_VERSION}, ${latest} is out`,
            fix: 'shiplua update',
          }
        : { ok: true, detail: `reachable · CLI ${CLI_VERSION} is the latest` };
    }),
    check('Sign-in', async () => {
      const status = await deps.signedIn();
      return status.allowed
        ? { ok: true, detail: `signed in · ${status.plan} plan` }
        : {
            ok: false,
            detail: `signed in · ${status.plan} plan`,
            fix: status.reason ?? 'shiplua chat is not on this plan',
          };
    }),
    check('Roblox Studio MCP', () => {
      const tools = deps.studioMcp();
      return tools === null
        ? {
            ok: null,
            detail: 'not connected',
            fix: 'Open Roblox Studio and turn on Studio MCP (Assistant settings), then restart shiplua',
          }
        : { ok: true, detail: `connected · ${tools} tools` };
    }),
    check('shipLua plugin', () => {
      const bridge = deps.bridge();
      if (!bridge) return { ok: null, detail: 'bridge not started' };
      if (!bridge.listening) {
        return {
          ok: false,
          detail: `port ${bridge.port} is in use`,
          fix: 'Close the other shiplua, or set SHIPLUA_BRIDGE_PORT here and in the plugin',
        };
      }
      return bridge.pluginConnected
        ? { ok: true, detail: `connected on port ${bridge.port}` }
        : {
            ok: null,
            detail: `waiting on port ${bridge.port}`,
            fix: `In Studio: shipLua panel › Agents › Connect AI tools, code ${bridge.code}`,
          };
    }),
    check('SDK in this folder', () => {
      const sdk = deps.sdk();
      return { ok: sdk.found ? true : null, detail: sdk.detail };
    }),
  ];
  const lines: DoctorLine[] = [];
  for (const run of checks) lines.push(await run());
  return lines;
}

/** "✓ Sign-in  signed in · Pro plan" lines, with "→ fix" under failures. */
export function doctorText(
  lines: DoctorLine[],
  paint: { ok(t: string): string; danger(t: string): string; dim(t: string): string },
): string[] {
  const width = Math.max(...lines.map((line) => line.name.length));
  const out: string[] = [];
  for (const line of lines) {
    const mark =
      line.ok === true ? paint.ok('✓') : line.ok === false ? paint.danger('✗') : paint.dim('·');
    out.push(`${mark} ${line.name.padEnd(width)}  ${line.detail}`);
    if (line.fix && line.ok !== true)
      out.push(`  ${' '.repeat(width)}  ${paint.dim(`→ ${line.fix}`)}`);
  }
  const failed = lines.filter((line) => line.ok === false).length;
  out.push(
    failed === 0
      ? paint.ok('Nothing is broken.')
      : paint.danger(`${failed} ${failed === 1 ? 'thing needs' : 'things need'} fixing.`),
  );
  return out;
}
