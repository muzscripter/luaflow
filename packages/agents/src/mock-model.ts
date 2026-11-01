import { FINISH_TOOL, type AgentModel, type StepRequest, type StepResult } from './model-port.js';

const STEP_DELAY_MS = 450;
const PLAN_WORDS = /\b(plan|tasks?|organi[sz]e|break (it )?down|schedule|prepare)\b/i;
const HANDOFF_WORDS = /\b(ask|hand (it )?off|tell|message)\b/i;
const DOC_WORDS = /\b(doc|document|spec|report|write[- ]?up|brief|save_doc)\b/i;

interface Read {
  name: string;
  data: unknown;
}

/**
 * Stand-in used when no AI provider is configured, so the screens can be tried. It reads the
 * briefing and the open tasks through the same gated tools a real run uses, may propose one small
 * demo work plan when asked for a plan, and finishes with a summary built only from what it read,
 * labelled as demo output and citing those records. Refused in production by the factory.
 */
export class MockAgentModel implements AgentModel {
  readonly provider = 'mock' as const;
  readonly isMock = true;
  readonly model = 'demo';

  constructor(private readonly delayMs = STEP_DELAY_MS) {}

  async step(request: StepRequest): Promise<StepResult> {
    const result = await this.answer(request);
    // Streaming callers get the whole text at once: there is nothing to stream from a stand-in.
    if (request.onText) {
      for (const block of result.content) if (block.type === 'text') request.onText(block.text);
    }
    return result;
  }

  private async answer(request: StepRequest): Promise<StepResult> {
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    const offered = new Set(request.tools.map((tool) => tool.name));
    const reads = readsSoFar(request);
    const called = new Set(
      request.messages.flatMap((message) =>
        message.content.flatMap((block) => (block.type === 'tool_use' ? [block.name] : [])),
      ),
    );
    const finish = request.tools.find((tool) => tool.name === FINISH_TOOL);
    const conversation = Boolean(
      (finish?.input_schema.properties as Record<string, unknown> | undefined)?.notes,
    );
    const question = firstUserText(request);

    // Agents page demo: hand the ask to the first teammate the prompt lists.
    const teammate = /agentId ([0-9a-f-]{36})/.exec(request.system)?.[1];
    if (
      offered.has('message_agent') &&
      !called.has('message_agent') &&
      teammate &&
      question.startsWith('New message from the member:') &&
      HANDOFF_WORDS.test(latestMessage(question))
    ) {
      return result([
        { type: 'text', text: 'Demo run: handing this to a teammate.' },
        {
          type: 'tool_use',
          id: 'demo_message_agent',
          name: 'message_agent',
          input: {
            agentId: teammate,
            message: `Can you look into this? ${latestMessage(question)}`.slice(0, 2000),
          },
        },
      ]);
    }

    const next = ['get_briefing', 'list_tasks'].find(
      (name) => offered.has(name) && !called.has(name),
    );
    const fallback = request.tools.find(
      (tool) => tool.name !== FINISH_TOOL && !called.has(tool.name),
    );
    if (next || (called.size === 0 && fallback)) {
      const name = next ?? fallback!.name;
      const input = name === 'list_tasks' ? { status: ['TODO', 'IN_PROGRESS', 'IN_REVIEW'] } : {};
      return result([
        { type: 'text', text: `Demo run: reading ${name}.` },
        { type: 'tool_use', id: `demo_${name}`, name, input },
      ]);
    }

    const tasks = taskRows(reads);
    const release = releaseRow(reads);
    if (
      conversation &&
      offered.has('save_doc') &&
      !called.has('save_doc') &&
      DOC_WORDS.test(question)
    ) {
      const body = [
        '# Summary',
        'Demo doc: no AI provider is connected, so this was filled only with records the run read.',
        '',
        '# Open work',
        ...(tasks.length > 0
          ? tasks.slice(0, 8).map((task) => `- #${task.number} ${task.title}`)
          : ['- No open tasks were found.']),
        ...(release ? ['', '# Next update', `- ${release.name}, ${release.percent}% ready`] : []),
      ].join('\n');
      return result([
        {
          type: 'tool_use',
          id: 'demo_doc',
          name: 'save_doc',
          input: {
            kind: /\breport\b/i.test(question) ? 'REPORT' : 'SPEC',
            title: demoTitle(question)
              .replace(/^Demo: /, 'Demo doc: ')
              .slice(0, 120),
            body,
            ...(release ? { releaseId: release.id } : {}),
          },
        },
      ]);
    }
    if (
      conversation &&
      offered.has('draft_work_plan') &&
      !called.has('draft_work_plan') &&
      PLAN_WORDS.test(question) &&
      tasks.length > 0
    ) {
      const picked = tasks.slice(0, 3);
      return result([
        {
          type: 'tool_use',
          id: 'demo_plan',
          name: 'draft_work_plan',
          input: {
            name: 'Demo plan: finish what is open',
            objective: release
              ? `Get ${release.name} ready by finishing its open work first.`
              : 'Finish the open, highest priority work first.',
            ...(release ? { releaseId: release.id } : {}),
            tasks: [
              ...picked.map((task, index) => ({
                title: `Review and unblock: ${task.title}`.slice(0, 200),
                size: 'SMALL',
                ...(index > 0 ? { dependsOn: [index] } : {}),
              })),
              {
                title: 'Playtest the build end to end',
                size: 'MEDIUM',
                dependsOn: [picked.length],
              },
            ],
          },
        },
      ]);
    }

    const cited = tasks.slice(0, 3);
    const citations = [
      ...(release ? [`release:${release.id}`] : []),
      ...cited.map((task) => `task:${task.number}`),
    ];
    let marker = 0;
    const lines = [
      'Demo answer: no AI provider is connected, so this is a template filled only with records the run read.',
    ];
    if (release) {
      lines.push(
        `The next release is ${release.name}, at ${release.percent}% ready [${++marker}].`,
      );
    }
    if (cited.length > 0) {
      lines.push(
        `Open tasks it read include ${cited.map((task) => `#${task.number} ${task.title} [${++marker}]`).join(', ')}.`,
      );
    }
    if (called.has('draft_work_plan')) {
      lines.push('It proposed a small demo plan below. Nothing changes until you accept it.');
    }
    if (called.has('save_doc')) {
      lines.push('It saved a demo doc to the Library; open it from the card below.');
    }
    lines.push('Add an Anthropic API key on the server for real answers.');
    return result([
      {
        type: 'tool_use',
        id: 'demo_finish',
        name: FINISH_TOOL,
        input: {
          headline: 'Demo answer: no AI provider is connected',
          conclusion: lines.join(' '),
          confidence: 'low',
          nextProposals: [],
          citations,
          ...(conversation
            ? {
                title: demoTitle(question),
                notes: 'Demo notes: no AI provider is connected, so nothing was learned.',
              }
            : {}),
        },
      },
    ]);
  }
}

function result(content: StepResult['content']): StepResult {
  return { content, stopReason: 'tool_use', model: 'demo', inputTokens: null, outputTokens: null };
}

function firstUserText(request: StepRequest): string {
  const block = request.messages[0]?.content.find((item) => item.type === 'text');
  const text = block && block.type === 'text' ? block.text : '';
  const marker = text.lastIndexOf('New message from the member:');
  return marker >= 0 ? text.slice(marker) : text;
}

function readsSoFar(request: StepRequest): Read[] {
  const names = new Map<string, string>();
  const reads: Read[] = [];
  for (const message of request.messages) {
    for (const block of message.content) {
      if (block.type === 'tool_use') names.set(block.id, block.name);
      if (block.type === 'tool_result' && !block.is_error) {
        const name = names.get(block.tool_use_id);
        if (!name) continue;
        try {
          reads.push({ name, data: JSON.parse(block.content) });
        } catch {
          reads.push({ name, data: null });
        }
      }
    }
  }
  return reads;
}

function taskRows(reads: Read[]): { number: number; title: string }[] {
  const list = reads.find((read) => read.name === 'list_tasks')?.data;
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (row): row is { number: number; title: string } =>
        typeof row === 'object' && row !== null && 'number' in row && 'title' in row,
    )
    .slice(0, 10);
}

function releaseRow(reads: Read[]): { id: string; name: string; percent: number } | null {
  const briefing = reads.find((read) => read.name === 'get_briefing')?.data as
    { releases?: { id: string; name: string; readiness?: { percent?: number } }[] } | undefined;
  const release = briefing?.releases?.[0];
  return release
    ? { id: release.id, name: release.name, percent: release.readiness?.percent ?? 0 }
    : null;
}

function demoTitle(question: string): string {
  const words = question
    .replace(/^New message from the member:\s*/i, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 7)
    .join(' ');
  return words ? `Demo: ${words}` : 'Demo conversation';
}

/** The newest message in a conversation prompt (after "New message from …:"). */
function latestMessage(prompt: string): string {
  const at = prompt.lastIndexOf('New message from ');
  if (at < 0) return prompt;
  const body = prompt.slice(at);
  const lineEnd = body.indexOf('\n');
  return (lineEnd < 0 ? body : body.slice(lineEnd + 1)).split('\n\n')[0]!.trim();
}
