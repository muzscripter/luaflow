import type { StudioModuleId } from '@luaflow/contracts';
import { assertModuleEnabled } from '@luaflow/orgs';
import type { Tool } from './tools.js';

/** The studio's turned-off modules (StudioModulesService.disabled). */
export interface McpModules {
  disabled(orgId: string): Promise<ReadonlySet<StudioModuleId>>;
}

/**
 * Tools that read or draft a module's own data. While the studio has any of a tool's modules
 * off, a call gets the same `module_disabled` refusal the website's routes give. The playbook
 * itself (`get_playbook`, `search_knowledge`) is general guidance, not studio data, and stays.
 */
export const TOOL_MODULES: Readonly<Record<string, readonly StudioModuleId[]>> = {
  list_experiments: ['experiments'],
  get_experiment_results: ['experiments'],
  propose_experiment: ['experiments'],
  plan_experiment: ['experiments'],
  get_experiment_ideas: ['experiments', 'playbook'],
  list_events: ['liveops'],
  get_event: ['liveops'],
  draft_event_plan: ['liveops'],
  get_player_feedback: ['feedback'],
  get_playbook_check: ['playbook'],
  suggest_playbook_answers: ['playbook'],
  compare_similar_games: ['market'],
};

export function withModuleCheck(modules: McpModules | undefined, tool: Tool): Tool {
  const needs = TOOL_MODULES[tool.name];
  if (!modules || !needs) return tool;
  return {
    ...tool,
    run: async (caller, args) => {
      const disabled = await modules.disabled(caller.ctx.org.id);
      for (const moduleId of needs) assertModuleEnabled(disabled, moduleId);
      return tool.run(caller, args);
    },
  };
}
