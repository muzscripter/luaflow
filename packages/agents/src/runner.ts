import { AppError } from '@luaflow/contracts';
import type { z } from 'zod';
import {
  FINISH_TOOL,
  FINISH_TOOL_SPEC,
  FinishRunSchema,
  type AgentModel,
  type ContentBlock,
  type FinishRun,
  type ModelMessage,
  type ThinkingEffort,
  type ToolSpec,
} from './model-port.js';

/** A tool already bound to the member it acts for. */
export interface RunnerTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  input: z.ZodType;
  /** True for the one tool that adds a draft; counts against the proposal cap. */
  draft?: boolean;
  run(args: unknown): Promise<unknown>;
  /** Records in a result the answer may cite; only these can become citations. */
  cite?(data: unknown): CitedSource[];
}

/** A record a tool returned, which an answer may cite by its ref (e.g. "task:42"). */
export interface CitedSource {
  ref: string;
  kind: 'task' | 'release' | 'event' | 'finding' | 'experience' | 'metric' | 'playbook' | 'doc';
  label: string;
  /** Where the app opens it; ids and numbers only. */
  target: Record<string, string | number>;
}

export interface RunnerCaps {
  maxToolCalls: number;
  maxModelSteps: number;
  maxProposals: number;
}

export const DEFAULT_CAPS: RunnerCaps = { maxToolCalls: 12, maxModelSteps: 8, maxProposals: 4 };

export type GateDecision = { allow: true } | { allow: false; reason: string };

export type StepSummary = Record<string, string | number | boolean>;

/** What the loop records about each step, in order. Ids and counts only, never prompt text. */
export interface StepRecord {
  kind: 'MODEL' | 'TOOL' | 'PROPOSAL';
  toolName?: string;
  decision?: 'ALLOWED' | 'DENIED';
  inputSummary?: StepSummary;
  outputSummary?: string;
  isError: boolean;
  durationMs: number;
}

export interface RunnerInput {
  model: AgentModel;
  tools: RunnerTool[];
  /** Decides each call before it runs. Denials are recorded and fed back; they never fail the run. */
  gate(tool: RunnerTool): GateDecision;
  /** Rules shared by every run; see StepRequest.sharedSystem. */
  sharedSystem?: string;
  system: string;
  user: string;
  /** Replaces the default finish_run spec, for conversation answers. */
  finishSpec?: ToolSpec;
  /** Adaptive thinking effort for providers that support it. */
  thinkingEffort?: ThinkingEffort;
  caps?: Partial<RunnerCaps>;
  onStep(step: StepRecord): Promise<void>;
  /** Checked before every model step; true ends the run ("Stop all Agents"). */
  stopped?: () => Promise<boolean>;
  clock?: () => number;
}

/** Why a run ended when a member stopped every Agent in the studio. */
export const STOPPED_MESSAGE = 'Stopped by you. Agents are turned off in this studio.';

export interface RunnerUsage {
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
  /** The largest single prompt, which is what has to fit the context window. */
  peakInputTokens: number | null;
  toolCalls: number;
  proposals: number;
  /** Every record the tools returned that an answer could cite, by ref. */
  seen: Map<string, CitedSource>;
}

export type RunnerResult =
  | ({ outcome: 'finished'; answer: FinishRun } & RunnerUsage)
  | ({ outcome: 'failed'; message: string } & RunnerUsage);

const MAX_RESULT_CHARS = 40_000;
const MAX_SUMMARY_CHARS = 500;
const MAX_SOURCES = 400;

function safeCite(tool: RunnerTool, data: unknown): CitedSource[] {
  if (!tool.cite) return [];
  try {
    return tool.cite(data);
  } catch {
    return [];
  }
}

/**
 * The agent loop: ask the model, run the tool calls it makes through the gate, feed the results
 * back, until it calls finish_run or a cap is hit. Pure apart from the tools and the callbacks,
 * so it is tested with fakes.
 */
export async function runAgentLoop(input: RunnerInput): Promise<RunnerResult> {
  const caps = { ...DEFAULT_CAPS, ...input.caps };
  const now = input.clock ?? (() => Date.now());
  const specs: ToolSpec[] = [
    ...input.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.inputSchema,
    })),
    input.finishSpec ?? FINISH_TOOL_SPEC,
  ];
  const messages: ModelMessage[] = [
    { role: 'user', content: [{ type: 'text', text: input.user }] },
  ];
  const usage: RunnerUsage = {
    model: null,
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    cacheWriteTokens: null,
    peakInputTokens: null,
    toolCalls: 0,
    proposals: 0,
    seen: new Map(),
  };
  const add = (
    key: 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens',
    value: number | null | undefined,
  ) => {
    if (value === undefined) return;
    if (value !== null) usage[key] = (usage[key] ?? 0) + value;
  };

  for (let step = 0; step < caps.maxModelSteps; step++) {
    if (input.stopped && (await input.stopped())) {
      return { outcome: 'failed', message: STOPPED_MESSAGE, ...usage };
    }
    const started = now();
    const result = await input.model.step({
      ...(input.sharedSystem ? { sharedSystem: input.sharedSystem } : {}),
      system: input.system,
      messages,
      tools: specs,
      ...(input.thinkingEffort ? { thinkingEffort: input.thinkingEffort } : {}),
    });
    usage.model = result.model;
    add('inputTokens', result.inputTokens);
    if (result.inputTokens !== null) {
      // Cached tokens still fill the context window, so they count toward the prompt size.
      const prompt = result.inputTokens + (result.cacheReadTokens ?? 0);
      usage.peakInputTokens = Math.max(usage.peakInputTokens ?? 0, prompt);
    }
    add('outputTokens', result.outputTokens);
    add('cacheReadTokens', result.cacheReadTokens);
    add('cacheWriteTokens', result.cacheWriteTokens);
    const text = result.content
      .filter((block): block is { type: 'text'; text: string } => block.type === 'text')
      .map((block) => block.text.trim())
      .filter(Boolean)
      .join(' ');
    await input.onStep({
      kind: 'MODEL',
      outputSummary: text ? clip(text, MAX_SUMMARY_CHARS) : undefined,
      inputSummary: {
        ...(result.inputTokens !== null ? { inputTokens: result.inputTokens } : {}),
        ...(result.outputTokens !== null ? { outputTokens: result.outputTokens } : {}),
      },
      isError: false,
      durationMs: now() - started,
    });
    const calls = result.content.filter(
      (block): block is Extract<ContentBlock, { type: 'tool_use' }> => block.type === 'tool_use',
    );
    messages.push({ role: 'assistant', content: result.content });
    if (calls.length === 0) {
      // A text-only turn: give the model a nudge rather than trusting the text as the answer.
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: `Call ${FINISH_TOOL} to end the run with your conclusion.` },
        ],
      });
      continue;
    }

    const results: ContentBlock[] = [];
    for (const call of calls) {
      if (call.name === FINISH_TOOL) {
        const parsed = FinishRunSchema.safeParse(call.input);
        if (parsed.success) {
          return { outcome: 'finished', answer: parsed.data, ...usage };
        }
        results.push(
          toolResult(call.id, `Invalid ${FINISH_TOOL} input: ${issues(parsed.error)}`, true),
        );
        continue;
      }
      const started = now();
      const tool = input.tools.find((candidate) => candidate.name === call.name);
      if (!tool) {
        results.push(toolResult(call.id, `Unknown tool: ${call.name.slice(0, 64)}`, true));
        continue;
      }
      usage.toolCalls += 1;
      const record = (fields: Partial<StepRecord>) =>
        input.onStep({
          kind: tool.draft ? 'PROPOSAL' : 'TOOL',
          toolName: tool.name,
          decision: 'ALLOWED',
          inputSummary: summarizeInput(call.input),
          isError: false,
          ...fields,
          durationMs: now() - started,
        });
      const deny = async (reason: string) => {
        await record({ decision: 'DENIED', outputSummary: reason });
        results.push(toolResult(call.id, `Not allowed: ${reason}`, true));
      };
      if (usage.toolCalls > caps.maxToolCalls) {
        await deny(`Over the limit of ${caps.maxToolCalls} tool calls. Call ${FINISH_TOOL} now.`);
        continue;
      }
      const decision = input.gate(tool);
      if (!decision.allow) {
        await deny(decision.reason);
        continue;
      }
      if (tool.draft && usage.proposals >= caps.maxProposals) {
        await deny(
          `Over the limit of ${caps.maxProposals} proposals per run. Put the rest in nextProposals.`,
        );
        continue;
      }
      const parsed = tool.input.safeParse(call.input ?? {});
      if (!parsed.success) {
        const message = `Invalid arguments: ${issues(parsed.error)}`;
        await record({ isError: true, outputSummary: clip(message, MAX_SUMMARY_CHARS) });
        results.push(toolResult(call.id, message, true));
        continue;
      }
      try {
        const data = await tool.run(parsed.data);
        if (tool.draft) usage.proposals += 1;
        for (const source of safeCite(tool, data)) {
          if (usage.seen.size < MAX_SOURCES) usage.seen.set(source.ref, source);
        }
        await record({ outputSummary: summarizeOutput(data) });
        results.push(toolResult(call.id, clip(JSON.stringify(data ?? null), MAX_RESULT_CHARS)));
      } catch (error) {
        if (!(error instanceof AppError)) {
          throw error;
        }
        await record({ isError: true, outputSummary: clip(error.message, MAX_SUMMARY_CHARS) });
        results.push(toolResult(call.id, error.message, true));
      }
    }
    messages.push({ role: 'user', content: results });
  }
  return {
    outcome: 'failed',
    message: `The agent used all ${caps.maxModelSteps} steps without finishing.`,
    ...usage,
  };
}

function toolResult(id: string, content: string, isError = false): ContentBlock {
  return { type: 'tool_result', tool_use_id: id, content, ...(isError ? { is_error: true } : {}) };
}

function issues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
    .join('; ');
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Top-level argument names and small values; long strings are cut, arrays become counts. */
export function summarizeInput(args: unknown): StepSummary {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return {};
  const summary: StepSummary = {};
  for (const [key, value] of Object.entries(args).slice(0, 12)) {
    if (typeof value === 'string') summary[key] = clip(value, 80);
    else if (typeof value === 'number' || typeof value === 'boolean') summary[key] = value;
    else if (Array.isArray(value)) summary[key] = `${value.length} items`;
    else if (value !== null && value !== undefined) summary[key] = 'object';
  }
  return summary;
}

/** "7 items", a draft's title, or "ok". Never the body of what was read. */
export function summarizeOutput(data: unknown): string {
  if (Array.isArray(data)) return `${data.length} ${data.length === 1 ? 'item' : 'items'}`;
  if (typeof data === 'object' && data !== null) {
    const record = data as Record<string, unknown>;
    if (Array.isArray(record.items)) {
      return `${record.items.length} ${record.items.length === 1 ? 'item' : 'items'}`;
    }
    if (typeof record.title === 'string') return clip(record.title, 200);
    if (typeof record.name === 'string') return clip(record.name, 200);
  }
  return 'ok';
}
