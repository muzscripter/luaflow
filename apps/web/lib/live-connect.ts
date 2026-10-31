/** The MCP command for an AI tool that drives Studio through the shipLua CLI (docs/ai-setup). */
export const MCP_INSTALL_COMMAND = 'claude mcp add shiplua-studio -- shiplua-mcp';

/**
 * The game Studio just connected to, comparing with what existed when the step opened: a Studio
 * sign-in that is new (its game), or else a game that is new. Null while still waiting.
 */
export function newlyConnectedGame(
  before: { tokenIds: ReadonlySet<string>; projectIds: ReadonlySet<string> } | null,
  tokens: readonly { id: string; project: { id: string; name: string } }[],
  projects: readonly { id: string; name: string }[],
): { projectId: string; name: string } | null {
  if (!before) return null;
  const token = tokens.find((t) => !before.tokenIds.has(t.id));
  if (token) return { projectId: token.project.id, name: token.project.name };
  const project = projects.find((p) => !before.projectIds.has(p.id));
  return project ? { projectId: project.id, name: project.name } : null;
}
