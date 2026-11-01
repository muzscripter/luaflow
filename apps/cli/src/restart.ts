import { spawn } from 'node:child_process';

/**
 * After "Yes, update now": run the new shiplua in place of this one, with the same arguments and
 * the same terminal, so nobody has to close and reopen it. Resolves with the new run's exit code.
 */
export function restartSelf(
  self: string,
  args: string[],
  run: typeof spawn = spawn,
): Promise<number> {
  return new Promise((resolve) => {
    const child = run(process.execPath, [self, ...args], {
      stdio: 'inherit',
      env: { ...process.env, SHIPLUA_RESTARTED: '1' },
    });
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 0));
  });
}
