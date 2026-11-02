import type { ExperimentsService, SavedAnalysesService, SdkService } from '@luaflow/analytics';
import { setupGuide, type ProjectDto, type SetupGuideDto } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import type { ProjectsService } from '@luaflow/projects';

export interface SetupGuideDeps {
  projects: ProjectsService;
  sdk: SdkService;
  saved: SavedAnalysesService;
  experiments: ExperimentsService;
}

export type GuideResult = SetupGuideDto & { projectId: string | null };

/**
 * The setup guide for one game, read from stored data only: whether the game is a shipLua
 * experience, the plan's room for games, the SDK version seen in events, the setup funnel and
 * A/B tests. Used by the Studio plugin route and the shipLua MCP tool.
 */
export async function buildSetupGuide(
  deps: SetupGuideDeps,
  ctx: MembershipContext,
  project: Pick<ProjectDto, 'id' | 'name'> | null,
  /** The SDK version the Studio plugin found in the open place, when it sent one. */
  placeSdkVersion: string | null = null,
): Promise<GuideResult> {
  const allowance = await deps.projects.gameAllowance(ctx);
  if (!project) {
    return {
      ...setupGuide({
        connected: false,
        experienceName: null,
        allowance,
        sdk: { version: null, lastEventAt: null },
        funnelSaved: false,
        abTests: 0,
      }),
      projectId: null,
    };
  }
  const [sdk, saved, experiments] = await Promise.all([
    deps.sdk.status(ctx, project.id),
    deps.saved.list(ctx, project.id),
    deps.experiments.list(ctx, project.id, { status: 'ALL' }),
  ]);
  return {
    ...setupGuide({
      connected: true,
      experienceName: project.name,
      allowance,
      sdk: { version: sdk.sdkVersion, lastEventAt: sdk.lastEventAt },
      placeSdkVersion,
      funnelSaved: saved.some((item) => item.kind === 'FUNNEL'),
      abTests: experiments.filter((item) => item.status !== 'ARCHIVED').length,
    }),
    projectId: project.id,
  };
}

/** The experience for a Roblox universe id among the caller's games, or null. */
export async function projectForUniverse(
  projects: ProjectsService,
  ctx: MembershipContext,
  universeId: string,
): Promise<ProjectDto | null> {
  const list = await projects.list(ctx);
  return (
    list.find((item) => item.robloxUniverseId === universeId && item.status === 'ACTIVE') ?? null
  );
}
