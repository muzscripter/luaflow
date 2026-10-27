import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, lastMailToken, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Doc {
  id: string;
  kind: string;
  title: string;
  body: string;
  excerpt: string;
  project: { id: string; name: string } | null;
  canEdit: boolean;
}

describe('library docs', () => {
  it('creates, edits, lists, searches and archives docs', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Pumpkin Obby',
    });
    const projectId = project.json<{ project: { id: string } }>().project.id;

    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/docs`, {
      kind: 'DESIGN',
      title: 'Pumpkin Obby GDD',
      body: '# Pitch\nJump across giant pumpkins before the harvest.',
      projectId,
    });
    expect(created.statusCode, created.body).toBe(201);
    const doc = created.json<{ doc: Doc }>().doc;
    expect(doc).toMatchObject({
      kind: 'DESIGN',
      project: { id: projectId, name: 'Pumpkin Obby' },
      excerpt: 'Pitch Jump across giant pumpkins before the harvest.',
      canEdit: true,
    });

    const edited = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/docs/${doc.id}`, {
      title: 'Pumpkin Obby design',
      kind: 'CASE_STUDY',
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(edited.json<{ doc: Doc }>().doc).toMatchObject({
      title: 'Pumpkin Obby design',
      kind: 'CASE_STUDY',
      body: '# Pitch\nJump across giant pumpkins before the harvest.',
    });

    const listed = await call(t, owner, 'GET', `/v1/orgs/${orgId}/docs?kind=CASE_STUDY`);
    expect(listed.json<{ items: Doc[] }>().items.map((item) => item.id)).toEqual([doc.id]);
    expect(
      (await call(t, owner, 'GET', `/v1/orgs/${orgId}/docs?kind=DESIGN`)).json<{ items: Doc[] }>()
        .items,
    ).toEqual([]);

    const found = await call(t, owner, 'GET', `/v1/orgs/${orgId}/search?q=harvest`);
    expect(found.json<{ results: { kind: string; id: string }[] }>().results).toContainEqual(
      expect.objectContaining({ kind: 'doc', id: doc.id }),
    );

    expect((await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/docs/${doc.id}`)).statusCode).toBe(
      204,
    );
    expect((await call(t, owner, 'GET', `/v1/orgs/${orgId}/docs/${doc.id}`)).statusCode).toBe(404);
    expect(
      (await call(t, owner, 'GET', `/v1/orgs/${orgId}/docs`)).json<{ items: Doc[] }>().items,
    ).toEqual([]);
  });

  it('rejects bad input', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const base = `/v1/orgs/${orgId}/docs`;
    expect((await call(t, owner, 'POST', base, { kind: 'DESIGN', title: '' })).statusCode).toBe(
      400,
    );
    expect((await call(t, owner, 'POST', base, { kind: 'SECRET', title: 'x' })).statusCode).toBe(
      400,
    );
    expect(
      (await call(t, owner, 'POST', base, { kind: 'NOTES', title: 'x', body: 'a'.repeat(100_001) }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call(t, owner, 'POST', base, { kind: 'NOTES', title: 'x', extra: true })).statusCode,
    ).toBe(400);
  });

  it('lets viewers read but not write', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const doc = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/docs`, { kind: 'NOTES', title: 'Ideas' })
    ).json<{ doc: Doc }>().doc;

    const viewer = await signup(t);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: viewer.email,
      role: 'VIEWER',
    });
    await call(t, viewer, 'POST', '/v1/invitations/accept', {
      token: lastMailToken(t, 'invitation'),
    });
    const read = await call(t, viewer, 'GET', `/v1/orgs/${orgId}/docs/${doc.id}`);
    expect(read.statusCode, read.body).toBe(200);
    expect(read.json<{ doc: Doc }>().doc.canEdit).toBe(false);
    expect(
      (await call(t, viewer, 'POST', `/v1/orgs/${orgId}/docs`, { kind: 'NOTES', title: 'Mine' }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call(t, viewer, 'PATCH', `/v1/orgs/${orgId}/docs/${doc.id}`, { title: 'Changed' }))
        .statusCode,
    ).toBe(403);
    expect((await call(t, viewer, 'DELETE', `/v1/orgs/${orgId}/docs/${doc.id}`)).statusCode).toBe(
      403,
    );
  });

  it('keeps other studios out', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const doc = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/docs`, {
        kind: 'NOTES',
        title: 'Secret plan',
      })
    ).json<{ doc: Doc }>().doc;
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Ours' });
    const projectId = project.json<{ project: { id: string } }>().project.id;

    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    // Not a member of the owner's studio: 404 everywhere.
    for (const [method, path, body] of [
      ['GET', `/v1/orgs/${orgId}/docs`, undefined],
      ['GET', `/v1/orgs/${orgId}/docs/${doc.id}`, undefined],
      ['PATCH', `/v1/orgs/${orgId}/docs/${doc.id}`, { title: 'Mine now' }],
      ['DELETE', `/v1/orgs/${orgId}/docs/${doc.id}`, undefined],
      ['POST', `/v1/orgs/${orgId}/docs`, { kind: 'NOTES', title: 'Planted' }],
    ] as const) {
      expect((await call(t, stranger, method, path, body)).statusCode, `${method} ${path}`).toBe(
        404,
      );
    }
    // Through their own studio: the doc and the experience do not exist there.
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${strangerOrg}/docs/${doc.id}`)).statusCode,
    ).toBe(404);
    expect(
      (await call(t, stranger, 'PATCH', `/v1/orgs/${strangerOrg}/docs/${doc.id}`, { title: 'x' }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await call(t, stranger, 'POST', `/v1/orgs/${strangerOrg}/docs`, {
          kind: 'NOTES',
          title: 'Linked',
          projectId,
        })
      ).statusCode,
    ).toBe(404);
    const search = await call(t, stranger, 'GET', `/v1/orgs/${strangerOrg}/search?q=Secret`);
    expect(search.json<{ results: unknown[] }>().results).toEqual([]);
    // And the owner still has it, untouched.
    const mine = await call(t, owner, 'GET', `/v1/orgs/${orgId}/docs/${doc.id}`);
    expect(mine.json<{ doc: Doc }>().doc.title).toBe('Secret plan');
  });
});
