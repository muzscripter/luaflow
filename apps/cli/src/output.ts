/**
 * Plain output helpers. In MCP mode stdout carries the protocol, so everything for people goes
 * to stderr there.
 */
let protocolOnStdout = false;

export function useStderrForPeople(): void {
  protocolOnStdout = true;
}

export function say(text = ''): void {
  (protocolOnStdout ? process.stderr : process.stdout).write(`${text}\n`);
}

export function warn(text: string): void {
  process.stderr.write(`${text}\n`);
  if (
    /upgrade|plan_limit_reached|AI credits are at 100%/i.test(text) &&
    !text.includes('/pricing')
  ) {
    process.stderr.write('Upgrade → https://shiplua.com/pricing\n');
  }
}
