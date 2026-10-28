import { AppError, type FunnelAssistResult } from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { buildFunnelAssist, FunnelDraftError, type FunnelDraftModel } from './funnel-draft.js';
import { assertProject, type AnalyticsAuthorizer } from './types.js';

/**
 * Drafts a funnel for one experience. Membership is checked before any model call.
 * The result is data for a person to review; this service does not write the game,
 * save the funnel, or create a task.
 */
export class FunnelAssistant {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: AnalyticsAuthorizer,
    private readonly model: FunnelDraftModel | null,
  ) {}

  async draft(
    ctx: MembershipContext,
    projectId: string,
    description: string,
  ): Promise<FunnelAssistResult> {
    await this.authorizer.assertAllowed(ctx, 'assistant.run');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      await assertProject(tx, orgId, projectId);
    });
    if (!this.model) {
      throw new AppError('provider_unavailable', 'No AI provider is configured on this server.');
    }
    try {
      return await buildFunnelAssist({ projectId, description, model: this.model });
    } catch (error) {
      if (error instanceof FunnelDraftError && error.kind === 'unavailable') {
        throw new AppError(
          'provider_unavailable',
          'The AI provider is unavailable. Try again shortly.',
        );
      }
      throw error;
    }
  }
}
