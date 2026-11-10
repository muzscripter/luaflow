import {
  MarketListItemParamsSchema,
  MarketListNameRequestSchema,
  MarketListParamsSchema,
  MarketSaveParamsSchema,
  OrgParamsSchema,
  SaveMarketGameRequestSchema,
  UpdateMarketSaveRequestSchema,
  type MarketListNameRequest,
  type MarketSavedIds,
  type MarketSavedResponse,
  type MarketWatchlistDto,
  type SaveMarketGameRequest,
  type UpdateMarketSaveRequest,
} from '@luaflow/contracts';
import type { MarketWatchService } from '@luaflow/market';
import type { OrgsService } from '@luaflow/orgs';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { Auth } from '../../common/decorators.js';
import { RequiresModule } from '../../common/module.guard.js';
import type { RequestAuth } from '../../common/request-context.js';
import { MARKET_WATCH, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
type SaveParams = { orgId: string; universeId: string };
type ListParams = { orgId: string; listId: string };
type ItemParams = { orgId: string; listId: string; universeId: string };

/** A member's saved Market games, lists, notes and alerts in one studio. Visible only to them. */
@RequiresModule('market')
@Controller('orgs/:orgId/market')
export class MarketWatchController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(MARKET_WATCH) private readonly watch: MarketWatchService,
  ) {}

  private ctx(auth: RequestAuth, orgId: string) {
    return this.orgs.getMembershipContext(orgId, auth.user.id);
  }

  @Get('saved')
  async saved(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<MarketSavedResponse> {
    return this.watch.saved(await this.ctx(auth, params.orgId));
  }

  @Get('saved-ids')
  async ids(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<MarketSavedIds> {
    return this.watch.ids(await this.ctx(auth, params.orgId));
  }

  @Post('saved')
  @HttpCode(204)
  async save(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(SaveMarketGameRequestSchema)) body: SaveMarketGameRequest,
  ): Promise<void> {
    await this.watch.save(await this.ctx(auth, params.orgId), body);
  }

  @Patch('saved/:universeId')
  @HttpCode(204)
  async update(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketSaveParamsSchema)) params: SaveParams,
    @Body(new ZodValidationPipe(UpdateMarketSaveRequestSchema)) body: UpdateMarketSaveRequest,
  ): Promise<void> {
    await this.watch.update(await this.ctx(auth, params.orgId), params.universeId, body);
  }

  @Delete('saved/:universeId')
  @HttpCode(204)
  async unsave(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketSaveParamsSchema)) params: SaveParams,
  ): Promise<void> {
    await this.watch.unsave(await this.ctx(auth, params.orgId), params.universeId);
  }

  @Post('lists')
  async createList(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(MarketListNameRequestSchema)) body: MarketListNameRequest,
  ): Promise<{ list: MarketWatchlistDto }> {
    return { list: await this.watch.createList(await this.ctx(auth, params.orgId), body.name) };
  }

  @Patch('lists/:listId')
  @HttpCode(204)
  async renameList(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketListParamsSchema)) params: ListParams,
    @Body(new ZodValidationPipe(MarketListNameRequestSchema)) body: MarketListNameRequest,
  ): Promise<void> {
    await this.watch.renameList(await this.ctx(auth, params.orgId), params.listId, body.name);
  }

  @Delete('lists/:listId')
  @HttpCode(204)
  async deleteList(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketListParamsSchema)) params: ListParams,
  ): Promise<void> {
    await this.watch.deleteList(await this.ctx(auth, params.orgId), params.listId);
  }

  @Put('lists/:listId/games/:universeId')
  @HttpCode(204)
  async addItem(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketListItemParamsSchema)) params: ItemParams,
  ): Promise<void> {
    await this.watch.addListItem(
      await this.ctx(auth, params.orgId),
      params.listId,
      params.universeId,
    );
  }

  @Delete('lists/:listId/games/:universeId')
  @HttpCode(204)
  async removeItem(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(MarketListItemParamsSchema)) params: ItemParams,
  ): Promise<void> {
    await this.watch.removeListItem(
      await this.ctx(auth, params.orgId),
      params.listId,
      params.universeId,
    );
  }

  @Post('alerts/read')
  @HttpCode(204)
  async readAlerts(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<void> {
    await this.watch.markAlertsRead(await this.ctx(auth, params.orgId));
  }
}
