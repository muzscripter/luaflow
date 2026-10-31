import { describe, expect, it } from 'vitest';
import { MessageAgentInputSchema, teamPreview } from './team.js';

describe('teamPreview', () => {
  it('flattens markdown to one line', () => {
    expect(teamPreview('## Found it\n\n- the **jump pad** misfires')).toBe(
      'Found it - the jump pad misfires',
    );
  });

  it('clips long text with an ellipsis', () => {
    const line = teamPreview('a'.repeat(200), 10);
    expect(line).toHaveLength(10);
    expect(line.endsWith('…')).toBe(true);
  });
});

describe('MessageAgentInputSchema', () => {
  it('rejects unknown keys, so a model cannot set the sender name', () => {
    const parsed = MessageAgentInputSchema.safeParse({
      agentId: '0190f5a0-0000-7000-8000-000000000000',
      message: 'Check the funnel',
      senderName: 'Owner',
    });
    expect(parsed.success).toBe(false);
  });
});
