import type { AssistantModel, ModelPlan, ModelRequest, ModelResult } from './model-port.js';

/**
 * Stand-in used when no AI provider is configured, so the screens can be tried. Every answer
 * says it is a demo and makes no claims about the game. Refused in production by the factory.
 */
export class MockAssistantModel implements AssistantModel {
  readonly provider = 'mock' as const;
  readonly isMock = true;
  readonly model = 'demo';

  generate(request: ModelRequest): Promise<ModelResult> {
    const refs = request.hints.refs;
    const pick = (prefix: string) => refs.filter((r) => r.startsWith(prefix)).slice(0, 2);
    const evidence = [...pick('P'), ...pick('F'), ...pick('X')];
    const plan: ModelPlan = {
      headline: 'Demo answer: no AI provider is connected',
      summary:
        'This is placeholder text so you can see how answers look. Add an Anthropic API key on the server to get real suggestions based on your game.',
      sections: [
        {
          heading: 'What a real answer would contain',
          items: [
            {
              title: 'Concrete next steps',
              detail: 'Each suggestion names what to build or change and roughly how big it is.',
              why: 'Shown here as an example of the layout only.',
              effort: 'small',
              impact: null,
              evidence,
            },
          ],
        },
      ],
      playerMessage:
        request.hints.task === 'PLAYER_NOTES'
          ? 'Demo update notes. A real answer would be written from your plan.'
          : null,
      dataGaps: ['No AI provider is configured on this server.'],
    };
    return Promise.resolve({ plan, model: this.model, inputTokens: null, outputTokens: null });
  }
}
