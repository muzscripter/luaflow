import {
  DocKindSchema,
  IdSchema,
  type CreateDocRequest,
  type DocDto,
  type DocSummaryDto,
  type ListDocsQuery,
} from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { z } from 'zod';
import { UNTRUSTED, type Tool, type ToolCaller } from './tools.js';

/** Studio docs: read as data, and written only by shipLua's own assistant for its member. */
export interface McpDocs {
  list(ctx: MembershipContext, query: ListDocsQuery): Promise<DocSummaryDto[]>;
  get(ctx: MembershipContext, docId: string): Promise<DocDto>;
  create(
    ctx: MembershipContext,
    input: CreateDocRequest,
    origin: { agentRunId: string; conversationId: string | null },
  ): Promise<DocDto>;
}

const BODY_SENT = 20_000;

/**
 * The Library's docs. A run reads them like any other record. Saving one is a write, so it is
 * offered with the proposing tools, only to shipLua's own runs (which record the conversation it
 * came from), and the doc is marked as written by AI for the team to review and edit.
 */
export function docTools(docs: McpDocs, appUrl: string): Tool[] {
  const link = (caller: ToolCaller, id: string) =>
    `${appUrl}/app/${caller.ctx.org.slug}/library/docs/${id}`;
  return [
    {
      name: 'list_docs',
      title: 'Docs',
      description: `The studio's docs in the Library: game design docs, update specs, plans, reports, case studies, postmortems and notes, newest first. Filter by experience, update (releaseId), LiveOps event or kind. Each has an excerpt; read one with get_doc. ${UNTRUSTED}`,
      input: z
        .object({
          projectId: IdSchema.optional(),
          releaseId: IdSchema.optional(),
          eventId: IdSchema.optional(),
          kind: DocKindSchema.optional(),
        })
        .strict(),
      action: 'project.read',
      run: async (caller, args) => {
        const rows = await docs.list(caller.ctx, args as ListDocsQuery);
        return rows.slice(0, 50).map((doc) => ({ ...doc, url: link(caller, doc.id) }));
      },
    },
    {
      name: 'get_doc',
      title: 'Doc',
      description: `One doc from the Library with its full text (long docs are cut) and the tasks that carry it out. Docs the member attached to their message are read with this. ${UNTRUSTED}`,
      input: z.object({ docId: IdSchema }).strict(),
      action: 'project.read',
      run: async (caller, args) => {
        const doc = await docs.get(caller.ctx, (args as { docId: string }).docId);
        const cut = doc.body.length > BODY_SENT;
        return {
          ...doc,
          body: cut ? `${doc.body.slice(0, BODY_SENT)}\n…` : doc.body,
          truncated: cut,
          url: link(caller, doc.id),
        };
      },
    },
    {
      name: 'save_doc',
      title: 'Save a doc to the Library',
      description:
        'Write a document and save it to the studio Library when the member asks for one (a spec, plan, report, brief, checklist or notes), or when they accepted your offer to write it. Plain text with markdown-style "#" headings and "-" lists; no HTML. Link it to the experience, update (releaseId) or LiveOps event it is about. Build it only from what the member said and what tools returned; label guesses and general advice as such and never invent numbers. It is saved at once, marked as written by AI, and the member can edit or archive it; after saving, tell them it is in the Library. One doc per request unless they ask for more.',
      input: z
        .object({
          kind: DocKindSchema,
          title: z.string().trim().min(1).max(120),
          body: z.string().min(1).max(60_000),
          projectId: IdSchema.optional(),
          releaseId: IdSchema.optional(),
          eventId: IdSchema.optional(),
        })
        .strict(),
      action: 'project.notes',
      draft: true,
      run: async (caller, args) => {
        if (!caller.agentRunId) {
          throw new Error('Docs are saved from shipLua’s own assistant only.');
        }
        const input = args as CreateDocRequest;
        const doc = await docs.create(caller.ctx, input, {
          agentRunId: caller.agentRunId,
          conversationId: caller.conversationId ?? null,
        });
        return {
          saved: true,
          id: doc.id,
          kind: doc.kind,
          title: doc.title,
          url: link(caller, doc.id),
        };
      },
    },
  ];
}
