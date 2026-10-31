import { describe, expect, it } from 'vitest';
import type { AgentRunStepDto } from '@luaflow/contracts';
import {
  groupedReadTools,
  specialistForTool,
  specialistProgressFromSteps,
  SPECIALIST_TOOLKITS,
} from './specialist-toolkits';

const step = (
  partial: Partial<AgentRunStepDto> & Pick<AgentRunStepDto, 'kind' | 'index'>,
): AgentRunStepDto => ({
  index: partial.index,
  kind: partial.kind,
  toolName: partial.toolName ?? null,
  decision: partial.decision ?? 'ALLOWED',
  isError: partial.isError ?? false,
  durationMs: partial.durationMs === undefined ? 10 : partial.durationMs,
  inputSummary: partial.inputSummary ?? null,
  outputSummary: partial.outputSummary ?? null,
  createdAt: partial.createdAt ?? '2026-10-28T12:00:00.000Z',
});

describe('specialistForTool', () => {
  it('maps known tools to specialists and the rest to orchestrator', () => {
    expect(specialistForTool('get_retention')).toBe('retention');
    expect(specialistForTool('list_experiments')).toBe('experiments');
    expect(specialistForTool('get_briefing')).toBe('orchestrator');
    expect(specialistForTool('totally_unknown')).toBe('orchestrator');
  });
});

describe('specialistProgressFromSteps', () => {
  it('marks lanes from recorded tool steps only', () => {
    const lanes = specialistProgressFromSteps(
      [
        step({ index: 0, kind: 'TOOL', toolName: 'get_briefing', durationMs: 5 }),
        step({ index: 1, kind: 'TOOL', toolName: 'get_retention', durationMs: null }),
      ],
      true,
    );
    expect(lanes.find((l) => l.id === 'orchestrator')?.status).toBe('complete');
    expect(lanes.find((l) => l.id === 'retention')?.status).toBe('running');
    expect(lanes.find((l) => l.id === 'monetization')?.status).toBe('pending');
  });
});

describe('groupedReadTools', () => {
  it('covers every catalog read tool exactly once across groups', () => {
    const groups = groupedReadTools();
    const names = groups.flatMap((g) => g.tools.map((t) => t.name));
    expect(new Set(names).size).toBe(names.length);
    expect(SPECIALIST_TOOLKITS.length).toBe(6);
    expect(groups[0]?.id).toBe('orchestrator');
  });
});
