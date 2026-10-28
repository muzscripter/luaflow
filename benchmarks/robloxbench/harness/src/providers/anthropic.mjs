/**
 * @param {{ apiKey: string, model: string }} opts
 */
export function createAnthropicProvider({ apiKey, model }) {
  return {
    id: 'anthropic',
    model,
    async complete(messages, { temperature = 0 } = {}) {
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n');
      const userMessages = messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          temperature,
          system: system || undefined,
          messages: userMessages,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Anthropic HTTP ${res.status}: ${body.slice(0, 400)}`);
      }
      const data = await res.json();
      const text = (data.content ?? [])
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n');
      return { text, raw: JSON.stringify(data) };
    },
  };
}
