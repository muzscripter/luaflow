/**
 * Plain output helpers. In MCP mode stdout carries the protocol, so everything for people goes
 * to stderr there.
 */
let protocolOnStdout = false;

export function useStderrForPeople(): void {
  protocolOnStdout = true;
}

let margin = '';

/** A left margin for every line people read, so text doesn't touch the window edge. */
export function setMargin(value: string): void {
  margin = value;
}

export const withMargin = (text: string) =>
  margin
    ? text
        .split('\n')
        .map((line) => (line ? `${margin}${line}` : line))
        .join('\n')
    : text;

let sink: ((text: string) => void) | null = null;

/** Sends everything people read to a full-window layout instead of plain stdout. */
export function setSink(value: ((text: string) => void) | null): void {
  sink = value;
}

export function say(text = ''): void {
  if (sink) sink(withMargin(text));
  else (protocolOnStdout ? process.stderr : process.stdout).write(`${withMargin(text)}\n`);
}

export function warn(text: string): void {
  if (sink) sink(withMargin(text));
  else process.stderr.write(`${withMargin(text)}\n`);
}
