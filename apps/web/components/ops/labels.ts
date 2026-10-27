import {
  AGENT_READ_TOOLS,
  type AgentConfidenceDto,
  type AgentReadTool,
  type AgentRunStatusDto,
  type AgentScheduleDto,
  type AgentTemplateDto,
  type AgentTriggerDto,
} from '@luaflow/contracts';
import { Eye, Rocket, ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';

export const TEMPLATES: {
  template: AgentTemplateDto;
  label: string;
  pitch: string;
  icon: LucideIcon;
  defaults: { name: string; reads: AgentReadTool[]; schedule: AgentScheduleDto };
}[] = [
  {
    template: 'STUDIO_WATCHER',
    label: 'Studio watcher',
    pitch: 'Reads the briefing each day and says what needs a person: overdue, blocked, critical.',
    icon: Eye,
    defaults: {
      name: 'Studio watcher',
      reads: ['get_briefing', 'list_tasks', 'list_releases', 'list_findings'],
      schedule: 'DAILY',
    },
  },
  {
    template: 'RELEASE_GUARD',
    label: 'Release guard',
    pitch: 'Opens the next release, checks its tasks and blockers, and says whether it can ship.',
    icon: Rocket,
    defaults: {
      name: 'Release guard',
      reads: ['list_releases', 'get_release', 'list_tasks', 'get_task'],
      schedule: 'DAILY',
    },
  },
  {
    template: 'AUDIT_ON_UPLOAD',
    label: 'Audit reviewer',
    pitch: 'After each Guardian audit, explains the serious findings and which have no task yet.',
    icon: ShieldCheck,
    defaults: {
      name: 'Audit reviewer',
      reads: ['list_experiences', 'list_findings', 'list_tasks'],
      schedule: 'NONE',
    },
  },
  {
    template: 'CUSTOM',
    label: 'Your own',
    pitch: 'Write the instructions yourself. Same tools, same limits, same approvals.',
    icon: Wrench,
    defaults: { name: '', reads: ['get_briefing'], schedule: 'NONE' },
  },
];

export const templateOf = (template: AgentTemplateDto) =>
  TEMPLATES.find((t) => t.template === template) ?? TEMPLATES[3]!;

export const TOOL_LABEL: Record<string, string> = Object.fromEntries(
  AGENT_READ_TOOLS.map((tool) => [tool.name, tool.label]),
);
TOOL_LABEL.draft_task = 'Propose a task';
TOOL_LABEL.draft_work_plan = 'Propose a plan';
TOOL_LABEL.draft_release_plan = 'Propose a release plan';
TOOL_LABEL.draft_event_plan = 'Propose an event plan';
TOOL_LABEL.propose_task_update = 'Propose a task change';
TOOL_LABEL.finish_run = 'Finish';

export const SCHEDULE_LABEL: Record<AgentScheduleDto, string> = {
  NONE: 'Only when someone runs it',
  HOURLY: 'Every hour',
  DAILY: 'Every day',
  WEEKLY: 'Every week',
};

export const TRIGGER_LABEL: Record<AgentTriggerDto, string> = {
  MANUAL: 'Run by hand',
  SCHEDULE: 'On schedule',
  AUDIT_UPLOAD: 'After an audit',
  QUESTION: 'Question',
};

export const RUN_STATUS_LABEL: Record<AgentRunStatusDto, string> = {
  QUEUED: 'Waiting',
  RUNNING: 'Working',
  SUCCEEDED: 'Finished',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

export const CONFIDENCE_LABEL: Record<AgentConfidenceDto, string> = {
  LOW: 'Low confidence',
  MEDIUM: 'Fairly confident',
  HIGH: 'Confident',
};
