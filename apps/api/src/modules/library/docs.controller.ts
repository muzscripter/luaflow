import type { DocsService } from '@luaflow/library';
import {
  CreateDocRequestSchema,
  DocParamsSchema,
  ListDocsQuerySchema,
  OrgParamsSchema,
  UpdateDocRequestSchema,
  type CreateDocRequest,
  type DocDto,
  type DocSummaryDto,
  type ListDocsQuery,
  type UpdateDocRequest,
} from '@luaflow/contracts';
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
  Query,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Auth } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { DOCS, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);
const docParams = new ZodValidationPipe(DocParamsSchema);
type DocParams = { orgId: string; docId: string };

function downloadName(title: string): string {
  const base = title
    .replace(/[^\w\s.-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80);
  return `${base || 'doc'}.md`;
}

/** Studio docs in the library: design documents, case studies, postmortems and notes. */
@Controller('orgs/:orgId/docs')
export class DocsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(DOCS) private readonly docs: DocsService,
  ) {}

  @Get()
  async list(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Query(new ZodValidationPipe(ListDocsQuerySchema)) query: ListDocsQuery,
  ): Promise<{ items: DocSummaryDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.docs.list(ctx, query) };
  }

  @Post()
  async create(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CreateDocRequestSchema)) body: CreateDocRequest,
  ): Promise<{ doc: DocDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { doc: await this.docs.create(ctx, body) };
  }

  @Get(':docId')
  async get(
    @Auth() auth: RequestAuth,
    @Param(docParams) params: DocParams,
  ): Promise<{ doc: DocDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { doc: await this.docs.get(ctx, params.docId) };
  }

  /**
   * Authenticated Markdown download. Membership required; never a public URL. Same tenant
   * isolation as GET :docId (non-members get 404).
   */
  @Get(':docId/download')
  async download(
    @Auth() auth: RequestAuth,
    @Param(docParams) params: DocParams,
    @Res({ passthrough: false }) reply: FastifyReply,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    const doc = await this.docs.get(ctx, params.docId);
    const body = `# ${doc.title}\n\n${doc.body}`;
    await reply
      .header('content-type', 'text/markdown; charset=utf-8')
      .header('content-disposition', `attachment; filename="${downloadName(doc.title)}"`)
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff')
      .send(body);
  }

  @Patch(':docId')
  async update(
    @Auth() auth: RequestAuth,
    @Param(docParams) params: DocParams,
    @Body(new ZodValidationPipe(UpdateDocRequestSchema)) body: UpdateDocRequest,
  ): Promise<{ doc: DocDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { doc: await this.docs.update(ctx, params.docId, body) };
  }

  @Delete(':docId')
  @HttpCode(204)
  async archive(@Auth() auth: RequestAuth, @Param(docParams) params: DocParams): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.docs.archive(ctx, params.docId);
  }
}
