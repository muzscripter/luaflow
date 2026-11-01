import { wrapText } from './tui.js';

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

export const currentMargin = () => margin;

export const withMargin = (text: string) =>
  margin
    ? text
        .split('\n')
        .map((line) => (line ? `${margin}${line}` : line))
        .join('\n')
    : text;

let wrapWidth: (() => number) | null = null;

/** Word-wraps what people read to this width (the agent's terminal), keeping the margin. */
export function setWrap(width: (() => number) | null): void {
  wrapWidth = width;
}

let recorder: ((text: string) => void) | null = null;

/**
 * Keeps a copy of every line said, so the agent can repaint the screen after a resize. Pass null
 * to stop.
 */
export function setRecorder(record: ((text: string) => void) | null): void {
  recorder = record;
}

const shown = (line: string) => (wrapWidth ? wrapText(line, wrapWidth()) : line);

export function say(text = ''): void {
  const line = withMargin(text);
  recorder?.(line);
  (protocolOnStdout ? process.stderr : process.stdout).write(`${shown(line)}\n`);
}

export function warn(text: string): void {
  const line = withMargin(text);
  recorder?.(line);
  process.stderr.write(`${shown(line)}\n`);
}
