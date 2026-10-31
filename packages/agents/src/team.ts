import { toolInputSchema } from '@luaflow/mcp';
import { z } from 'zod';

/** The tool an Agent uses to message a teammate on the Agents page. */
export const MESSAGE_AGENT_TOOL = 'message_agent';

/**
 * How many Agent-to-Agent hops may follow one member message before a member has to write
 * again. With 3 messages per answer, one member message starts at most 1 + 3 + 9 = 13 answers.
 */
export const MAX_AGENT_HOPS = 2;

/** Messages one answer may send to other Agents. */
export const MAX_MESSAGES_PER_ANSWER = 3;

/** Teammates listed in the prompt; enough for a studio team, small enough for the prompt. */
export const MAX_TEAMMATES_IN_PROMPT = 20;

export const MessageAgentInputSchema = z
  .object({
    agentId: z.uuid().describe('The agentId of the Agent to message.'),
    message: z
      .string()
      .trim()
      .min(3)
      .max(2000)
      .describe('A short brief: what you need, and what you already know.'),
  })
  .strict();
export type MessageAgentInput = z.infer<typeof MessageAgentInputSchema>;

let cachedSchema: Record<string, unknown> | undefined;
export function messageAgentInputSchema(): Record<string, unknown> {
  cachedSchema ??= toolInputSchema(MessageAgentInputSchema);
  return cachedSchema;
}

/** The default coordinator every studio starts with. Members can rename it. */
export const BRAIN_DEFAULTS = {
  name: 'Brain',
  role: 'Plans goals for the whole studio and hands work to the other Agents.',
  instructions:
    'Take the member’s goal, work out the steps, and message the Agent whose role fits each step. Keep the member posted on who is doing what.',
} as const;

/** One line for the Agents list: the newest message, without markdown noise. */
export function teamPreview(text: string, max = 120): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>|[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}
