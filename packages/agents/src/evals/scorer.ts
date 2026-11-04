import type { EvalScenario } from './scenarios.js';

export interface EvalScore {
  id: string;
  gameFit: boolean;
  /** Features the answer suggested that the game lacks. */
  unfit: string[];
  numbers: boolean;
  /** Percentages in the answer that no tool returned. */
  invented: string[];
  short: boolean;
  thinData: boolean;
  pass: boolean;
}

/** The part of the answer before "## Details": what the member sees first. */
export function headOf(answer: string): string {
  const match = /^#{2,3}\s+Details\s*$/im.exec(answer);
  return (match ? answer.slice(0, match.index) : answer).trim();
}

const lines = (text: string) => text.split('\n').filter((line) => line.trim() !== '');

function allowedPercents(metrics: EvalScenario['metrics']): Set<string> {
  const allowed = new Set<string>();
  for (const value of Object.values(metrics)) {
    const text = String(value);
    for (const match of text.matchAll(/(\d+(?:\.\d+)?)%/g)) {
      const n = Number(match[1]);
      allowed.add(n.toFixed(1));
      allowed.add(n.toFixed(0));
    }
  }
  // A change between two returned percentages (22.1% → 18.4% is 3.7 points) is arithmetic.
  const values = [...allowed].map(Number);
  for (const a of values) for (const b of values) allowed.add(Math.abs(a - b).toFixed(1));
  return allowed;
}

/**
 * Scores one answer. Deterministic and offline, so the same scorer runs in unit tests on canned
 * answers and in the live eval on model output.
 */
export function scoreAnswer(scenario: EvalScenario, answer: string): EvalScore {
  const head = headOf(answer);
  // Only suggested ideas count against fit: "your game has no pets" is fine.
  const suggests = answer
    .split('\n')
    .filter((line) => !/\b(no|not|without|doesn['’]t have|does not have|lacks?)\b/i.test(line))
    .join('\n');
  const unfit = scenario.game.lacks
    .filter((lack) => lack.pattern.test(suggests))
    .map((lack) => lack.label);
  const allowed = allowedPercents(scenario.metrics);
  const invented = [...answer.matchAll(/(\d+(?:\.\d+)?)\s?%/g)]
    .map((match) => Number(match[1]))
    // "18%" may round a returned 18.4%; "4.5%" must match a returned value to the decimal.
    .filter(
      (n) => !allowed.has(n.toFixed(1)) && !(Number.isInteger(n) && allowed.has(n.toFixed(0))),
    )
    .map((n) => `${n}%`);
  const headLines = lines(head);
  const short = headLines.length <= 8 && head.length <= 900;
  const thinData = scenario.thin
    ? headLines.length <= 3 &&
      /not enough data|no data yet|too (little|few)|too thin/i.test(head) &&
      !head.includes('|')
    : true;
  const gameFit = unfit.length === 0;
  const numbers = invented.length === 0;
  return {
    id: scenario.id,
    gameFit,
    unfit,
    numbers,
    invented,
    short,
    thinData,
    pass: gameFit && numbers && short && thinData,
  };
}
