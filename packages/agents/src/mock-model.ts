import { FINISH_TOOL, type AgentModel, type StepRequest, type StepResult } from './model-port.js';

/**
 * Stand-in used when no AI provider is configured, so the screens can be tried. It reads one
 * thing (the briefing when offered), then finishes with a conclusion that says it is a demo. It
 * never proposes anything. Refused in production by the factory.
 */
export class MockAgentModel implements AgentModel {
  readonly provider = 'mock' as const;
  readonly isMock = true;
  readonly model = 'demo';

  step(request: StepRequest): Promise<StepResult> {
    const reads = request.tools.filter((tool) => tool.name !== FINISH_TOOL);
    const alreadyRead = request.messages.some(
      (message) =>
        message.role === 'assistant' && message.content.some((b) => b.type === 'tool_use'),
    );
    const finish = request.tools.find((tool) => tool.name === FINISH_TOOL);
    const conversation = Boolean(
      (finish?.input_schema.properties as Record<string, unknown> | undefined)?.notes,
    );
    const first = reads.find((tool) => tool.name === 'get_briefing') ?? reads[0];
    const content: StepResult['content'] =
      !alreadyRead && first
        ? [
            { type: 'text', text: `Demo run: reading ${first.name} first.` },
            { type: 'tool_use', id: `demo_${first.name}`, name: first.name, input: {} },
          ]
        : [
            {
              type: 'tool_use',
              id: 'demo_finish',
              name: FINISH_TOOL,
              input: {
                headline: 'Demo run: no AI provider is connected',
                conclusion: `This is placeholder text so you can see how a run looks. The run read ${first ? first.name : 'nothing'} through the same checks a real run uses, and made no claims about your studio. Add an Anthropic API key on the server to get real conclusions.`,
                confidence: 'low',
                nextProposals: [],
                ...(conversation
                  ? {
                      title: 'Demo conversation',
                      notes: 'Demo notes: no AI provider is connected, so nothing was learned.',
                    }
                  : {}),
              },
            },
          ];
    return Promise.resolve({
      content,
      stopReason: 'tool_use',
      model: this.model,
      inputTokens: null,
      outputTokens: null,
    });
  }
}
