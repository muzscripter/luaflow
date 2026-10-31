/*
 * Homepage: how to use the shipLua MCP server. Three steps, the tools grouped by what they do
 * (names exactly as the server lists them), and things to ask. Keep the names in step with
 * packages/mcp/src/tools.ts.
 */

const STEPS = [
  {
    title: 'Make a token',
    body: 'In shipLua, open Settings › AI tools and create a personal token. Read tokens only read; drafting tokens can also propose work.',
  },
  {
    title: 'Paste one line',
    body: 'Copy the setup line for Claude Code, Cursor, VS Code or Codex into your terminal or editor settings.',
  },
  {
    title: 'Ask in plain words',
    body: 'Your agent picks the right tools. You don’t need to name them, but you can.',
  },
];

export const MCP_TOOL_GROUPS = [
  {
    title: 'Understand your numbers',
    tools: [
      'get_game_metrics',
      'get_retention',
      'get_funnel',
      'draft_funnel',
      'query_analytics',
      'list_anomalies',
      'get_player_feedback',
    ],
  },
  {
    title: 'Judge an update',
    tools: ['get_release_impact', 'compare_similar_games', 'get_experiment_results', 'show_chart'],
  },
  {
    title: 'Plan the next one',
    tools: ['draft_event_plan', 'draft_task', 'propose_experiment', 'plan_experiment'],
  },
  {
    title: 'Set up tracking',
    tools: ['plan_funnel_setup', 'save_setup_funnel', 'get_funnel_setup_status', 'check_update'],
  },
  {
    title: 'Know your studio',
    tools: ['get_briefing', 'list_tasks', 'list_releases', 'get_project_context'],
  },
];

export const MCP_ASKS = [
  'Did Update 41 help day 1 retention?',
  'Where do new players quit the tutorial?',
  'Plan a Halloween event for next Friday and draft the tasks.',
  'Set up an A/B test for a cheaper starter pack.',
];

export function McpGuide() {
  return (
    <div className="mt-16 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
      <div className="site-reveal">
        <h3 className="text-xl font-semibold tracking-[-0.02em] text-fg">Set it up in a minute</h3>
        <ol className="site-stagger mt-6 space-y-5">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand/15 font-mono text-xs text-accent">
                {index + 1}
              </span>
              <span className="text-sm leading-6 text-fg-2">
                <span className="block font-medium text-fg">{step.title}</span>
                {step.body}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-2xs font-medium text-fg-2">Try asking</p>
        <ul className="mt-3 space-y-2">
          {MCP_ASKS.map((ask) => (
            <li
              key={ask}
              className="w-fit rounded-lg bg-white/[0.04] px-3 py-1.5 text-[13px] text-fg-2 hairline"
            >
              {ask}
            </li>
          ))}
        </ul>
      </div>
      <div className="site-reveal">
        <h3 className="text-xl font-semibold tracking-[-0.02em] text-fg">What your agent can do</h3>
        <ul className="site-stagger mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {MCP_TOOL_GROUPS.map((group) => (
            <li key={group.title} className="rounded-xl bg-surface p-4 hairline">
              <p className="text-sm font-medium text-fg">{group.title}</p>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {group.tools.map((tool) => (
                  <li
                    key={tool}
                    className="rounded-md bg-bg px-1.5 py-0.5 font-mono text-[11px] text-fg-2 hairline"
                  >
                    {tool}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs leading-5 text-fg-2">
          Tools that draft work need a drafting token and a developer role. Drafts wait in shipLua
          until a person accepts them. The full list is in the{' '}
          <a href="/docs/ai-tools" className="text-fg-2 underline underline-offset-4">
            AI tools docs
          </a>
          .
        </p>
      </div>
    </div>
  );
}
