import type { CliFeaturesDto } from '@luaflow/contracts';
import type { LocalTool } from './mcp-stdio.js';
import type { Remote } from './remote.js';
import type { Paint } from './tui.js';

/**
 * The dashboard's features in the terminal (/features) and as a tool the agent reads before it
 * offers something: what is open, what a higher plan, two-step sign-in or the member's role
 * locks, and what waits for a person to approve on the web. The server decides; this only shows.
 */

const AI_WORDS: Record<CliFeaturesDto['features'][number]['ai'], string> = {
  does: 'AI can do it',
  drafts: 'AI drafts, you approve',
  never: 'you do it on the web',
};

export function featureLines(
  list: CliFeaturesDto,
  site: string,
  studioPath: string | null,
  paint: Paint,
): string[] {
  const out: string[] = [
    `${paint.strong('shipLua features')} ${paint.dim(`· ${list.plan.name} plan · ${list.role.toLowerCase().replace('_', ' ')}${list.twoStep.enabled ? ' · two-step on' : ''}`)}`,
  ];
  let area = '';
  for (const feature of list.features) {
    if (feature.area !== area) {
      area = feature.area;
      out.push('', paint.dim(area));
    }
    const mark =
      feature.status === 'available'
        ? paint.ok('✓')
        : feature.status === 'approval'
          ? paint.accent('◐')
          : paint.danger('✗');
    const why = feature.locks.map((lock) => lock.text).join(' ');
    out.push(
      `  ${mark} ${feature.label.padEnd(40)} ${paint.dim(AI_WORDS[feature.ai])}${why ? `\n      ${feature.status === 'locked' ? paint.warn(why) : paint.dim(why)}` : ''}`,
    );
  }
  if (list.warnings.length > 0) {
    out.push('');
    for (const warning of list.warnings) out.push(`${paint.warn('●')} ${warning}`);
  }
  out.push(
    '',
    paint.dim(
      `✓ open · ◐ a person approves it on the web · ✗ locked. Dashboard: ${site}/app${studioPath ? `/${studioPath}` : ''}`,
    ),
  );
  return out;
}

/** The agent's view of the same list, so it never offers what is locked. */
export function featuresTool(remote: Remote): LocalTool {
  return {
    name: 'shiplua_features',
    title: 'shipLua features',
    description:
      "Every shipLua dashboard feature for this member: status available / approval (a person approves on the web) / locked (needs a higher plan, two-step sign-in, or another role), what the AI may do (does, drafts, never), and plan-limit warnings. Read it before offering a feature; never try a locked one, and for 'never' or 'approval' send the person to the dashboard path.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    readOnly: true,
    run: () => remote.features(),
  };
}
