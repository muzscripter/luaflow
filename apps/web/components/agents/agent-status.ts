import type { AgentTeamDto, TeamAgentDto } from '@luaflow/contracts';

export interface AgentStatus {
  label: string;
  tone: 'ok' | 'idle' | 'danger';
  pulse: boolean;
}

/** One status per Agent. "Stop all" wins; paused is grey, never warning-coloured. */
export function agentStatus(agent: TeamAgentDto, stopped: AgentTeamDto['stopped']): AgentStatus {
  if (stopped) {
    return {
      label: stopped.byYou ? 'Stopped by you' : `Stopped by ${stopped.by}`,
      tone: 'danger',
      pulse: false,
    };
  }
  if (!agent.enabled) return { label: 'Paused', tone: 'idle', pulse: false };
  if (agent.working) return { label: 'Working', tone: 'ok', pulse: true };
  return { label: 'Idle', tone: 'idle', pulse: false };
}

/** The sidebar line under an Agent's name. */
export function previewLine(agent: TeamAgentDto, stopped: AgentTeamDto['stopped']): string {
  if (stopped) return agentStatus(agent, stopped).label;
  if (!agent.enabled) return 'Paused';
  if (!agent.preview) return agent.role ?? 'No messages yet';
  const who =
    agent.preview.from === agent.name
      ? ''
      : `${agent.preview.from === 'you' ? 'You' : agent.preview.from}: `;
  return `${who}${agent.preview.text}`;
}
