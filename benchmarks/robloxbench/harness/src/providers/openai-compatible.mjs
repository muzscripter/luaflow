/**
 * OpenAI Chat Completions-compatible provider (OpenAI, local gateways, etc.).
 * @param {{ apiKey: string, model: string, baseUrl: string, id?: string }} opts
 */
export function createOpenAICompatibleProvider({ apiKey, model, baseUrl, id = 'openai' }) {
  const root = baseUrl.replace(/\/$/, '');
  return {
    id,
    model,
    async complete(messages, { temperature = 0 } = {}) {
      const res = await fetch(`${root}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature,
          messages,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`OpenAI-compatible HTTP ${res.status}: ${body.slice(0, 400)}`);
      }
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content ?? '';
      return { text, raw: JSON.stringify(data) };
    },
  };
}
