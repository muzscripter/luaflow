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
    label: 'Update guard',
    pitch: 'Opens the next update, checks its tasks and blockers, and says whether it can ship.',
    icon: Rocket,
    defaults: {
      name: 'Update guard',
      reads: ['list_releases', 'get_release', 'list_tasks', 'get_task'],
      schedule: 'DAILY',
    },
  },
  {
    template: 'AUDIT_ON_UPLOAD',
    label: 'Code review reader',
    pitch: 'After each code review, explains the serious findings and which have no task yet.',
    icon: ShieldCheck,
    defaults: {
      name: 'Code review reader',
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
TOOL_LABEL.draft_release_plan = 'Propose an update plan';
TOOL_LABEL.draft_event_plan = 'Propose an event plan';
TOOL_LABEL.propose_task_update = 'Propose a task change';
TOOL_LABEL.draft_update_plan = 'Propose a game update';
TOOL_LABEL.finish_run = 'Finish';

/**
 * What a tool call means for the game, in plain words: [while it runs, once it is done]. The AI
 * workspace shows these as its thinking steps, so a member sees why it looked at each thing.
 */
export const TOOL_STEP: Record<string, [string, string]> = {
  get_studio: ['Looking at your studio', 'Looked at your studio'],
  get_project_context: ['Reading the game’s notes and plans', 'Read the game’s notes and plans'],
  get_briefing: ['Checking what needs attention', 'Checked what needs attention'],
  list_tasks: ['Checking the task board', 'Checked the task board'],
  get_task: ['Reading a task', 'Read a task'],
  list_releases: ['Checking planned updates', 'Checked planned updates'],
  get_release: ['Reading an update’s tasks', 'Read an update’s tasks'],
  list_experiences: ['Looking at your games', 'Looked at your games'],
  list_findings: ['Checking script problems', 'Checked script problems'],
  list_events: ['Checking LiveOps events', 'Checked LiveOps events'],
  get_event: ['Reading an event', 'Read an event'],
  get_game_metrics: ['Checking how the game is doing', 'Checked game stats'],
  get_release_impact: [
    'Checking what the last update changed',
    'Checked what the last update changed',
  ],
  get_ad_readiness: ['Checking where new players come from', 'Checked where new players come from'],
  get_playbook: ['Looking up Roblox design advice', 'Looked up Roblox design advice'],
  search_knowledge: ['Checking the Roblox knowledge base', 'Checked the Roblox knowledge base'],
  get_playbook_check: ['Checking what fits this game', 'Checked what fits this game'],
  get_setup_help: ['Finding setup steps', 'Found setup steps'],
  query_analytics: ['Digging into the numbers', 'Dug into the numbers'],
  show_chart: ['Drawing a chart', 'Drew a chart'],
  get_period_summary: ['Summarising the period', 'Summarised the period'],
  get_player_feedback: ['Reading what players say', 'Read what players say'],
  compare_similar_games: ['Comparing with similar games', 'Compared with similar games'],
  get_retention: ['Checking who comes back', 'Checked who comes back'],
  get_funnel: ['Checking where players drop off', 'Checked where players drop off'],
  draft_funnel: [
    'Drafting a funnel and the tracking code',
    'Drafted a funnel and the tracking code',
  ],
  get_sdk_status: ['Checking the SDK setup', 'Checked the SDK setup'],
  plan_funnel_setup: ['Planning the funnel steps', 'Planned the funnel steps'],
  save_setup_funnel: ['Saving the funnel', 'Saved the funnel'],
  get_funnel_setup_status: ['Checking for first events', 'Checked for first events'],
  check_update: ['Checking for updates', 'Checked for updates'],
  list_anomalies: ['Looking for odd days', 'Looked for odd days'],
  list_experiments: ['Checking A/B tests', 'Checked A/B tests'],
  get_experiment_results: ['Reading A/B test results', 'Read A/B test results'],
  plan_experiment: ['Sizing an A/B test', 'Sized an A/B test'],
  get_experiment_ideas: ['Finding A/B tests that fit', 'Found A/B tests that fit'],
  diagnose_game: ['Working out why, with the numbers', 'Worked out why, with the numbers'],
  get_update_timing: [
    'Checking player countries, platforms and hours to pick the best time to ship',
    'Picked the best time to ship from player countries, platforms and hours',
  ],
  draft_update_plan: ['Planning the update', 'Proposed the update'],
  draft_task: ['Writing up a task', 'Proposed a task'],
  draft_work_plan: ['Writing up a plan', 'Proposed a plan'],
  draft_release_plan: ['Writing up an update plan', 'Proposed an update plan'],
  draft_event_plan: ['Writing up an event plan', 'Proposed an event plan'],
  propose_task_update: ['Writing up a task change', 'Proposed a task change'],
  propose_experiment: ['Drafting an A/B test', 'Drafted an A/B test'],
  suggest_playbook_answers: ['Filling in the checklist', 'Suggested checklist answers'],
  remember: ['Noting something to remember', 'Suggested something to remember'],
  finish_run: ['Writing the answer', 'Wrote the answer'],
};

export const SCHEDULE_LABEL: Record<AgentScheduleDto, string> = {
  NONE: 'Only when someone runs it',
  HOURLY: 'Every hour',
  DAILY: 'Every day',
  WEEKLY: 'Every week',
};

export const TRIGGER_LABEL: Record<AgentTriggerDto, string> = {
  MANUAL: 'Run by hand',
  SCHEDULE: 'On schedule',
  AUDIT_UPLOAD: 'After a code review',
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
