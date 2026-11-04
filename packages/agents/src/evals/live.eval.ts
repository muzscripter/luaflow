/**
 * The live AI-quality eval: runs the 20 scenarios through the real prompt and model and scores
 * them. Costs real credits, so it runs only by hand with a key:
 *
 *   ANTHROPIC_API_KEY=... pnpm --filter @luaflow/agents eval
 *
 * EVAL_MODEL picks a model (default: what the router picks per scenario). The report is written
 * to EVAL_REPORT (default eval-report.json) and printed as a table. Never runs in CI.
 */
/* eslint-disable no-console -- the eval prints its report table by design. */
import { writeFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { describeModel } from '../model-roster.js';
import { buildConversationPrompt } from '../prompt.js';
import { routeModel } from '../router.js';
import { EVAL_SCENARIOS } from './scenarios.js';
import { scoreAnswer, type EvalScore } from './scorer.js';

const key = process.env.ANTHROPIC_API_KEY;
const ROSTER = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'].map((id, i) =>
  describeModel(id, 'anthropic', i === 0),
);
/** List price per million tokens (USD), input and output, for the cost column. */
const PRICE: Record<string, [number, number]> = {
  'claude-haiku-5-5': [1, 5],
  'claude-sonnet-5-5': [3, 15],
  'claude-opus-5-5': [5, 25],
};

describe.skipIf(!key)('live eval', () => {
  it('scores every scenario', { timeout: 20 * 60_000 }, async () => {
    const client = new Anthropic({ apiKey: key });
    const rows: (EvalScore & { model: string; costUsd: number })[] = [];
    for (const scenario of EVAL_SCENARIOS) {
      const model =
        process.env.EVAL_MODEL ??
        routeModel({ message: scenario.question, kind: 'conversation' }, ROSTER)!.modelId;
      const prompt = buildConversationPrompt({
        orgName: 'Eval Studio',
        role: 'Owner',
        context: [
          {
            label: 'experience',
            name: scenario.game.name,
            id: '00000000-0000-7000-8000-000000000001',
          },
        ],
        notes: null,
        history: [],
        compacted: 0,
        message: scenario.question,
        needsTitle: false,
        reads: [],
        proposes: [],
        caps: { maxToolCalls: 0, maxProposals: 0 },
        game: {
          name: scenario.game.name,
          genre: scenario.game.genre,
          coreLoop: scenario.game.coreLoop,
          audience: null,
        },
        memory: scenario.game.has.map((system) => ({
          kind: 'FACT',
          text: `The game has ${system}.`,
          kept: true,
        })),
      });
      const user = `${prompt.user}\n\nTool results already read (get_game_metrics, get_sdk_status): ${JSON.stringify(
        scenario.metrics,
      )}\n\nAnswer as plain markdown now; there are no tools in this eval.`;
      const response = await client.messages.create({
        model,
        max_tokens: 1200,
        system: `${prompt.shared}\n\n${prompt.system}`,
        messages: [{ role: 'user', content: user }],
      });
      const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');
      const [inPrice, outPrice] = PRICE[model] ?? [0, 0];
      rows.push({
        ...scoreAnswer(scenario, text),
        model,
        costUsd:
          (response.usage.input_tokens * inPrice + response.usage.output_tokens * outPrice) / 1e6,
      });
    }
    writeFileSync(process.env.EVAL_REPORT ?? 'eval-report.json', JSON.stringify(rows, null, 2));
    console.table(
      rows.map((r) => ({
        id: r.id,
        model: r.model,
        pass: r.pass,
        fit: r.unfit.join(',') || 'ok',
        numbers: r.invented.join(',') || 'ok',
        short: r.short,
        thin: r.thinData,
        usd: r.costUsd.toFixed(4),
      })),
    );
    const passed = rows.filter((r) => r.pass).length;
    console.log(
      `${passed}/${rows.length} passed, $${rows.reduce((s, r) => s + r.costUsd, 0).toFixed(3)}`,
    );
    expect(passed).toBeGreaterThanOrEqual(Number(process.env.EVAL_MIN_PASS ?? 16));
  });
});
