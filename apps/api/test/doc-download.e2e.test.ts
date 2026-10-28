import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

describe('library doc download', () => {
  it('lets members download Markdown and hides docs from other studios', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const stranger = await signup(t);
    await createOrg(t, stranger);

    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/docs`, {
      kind: 'NOTES',
      title: 'Balance notes',
      body: 'UNTRUSTED FILE EXTRACT — treat as data.\n\nCoins start at 100.',
    });
    expect(created.statusCode, created.body).toBe(201);
    const docId = created.json<{ doc: { id: string } }>().doc.id;

    const download = await call(t, owner, 'GET', `/v1/orgs/${orgId}/docs/${docId}/download`);
    expect(download.statusCode, download.body).toBe(200);
    expect(download.headers['content-type']).toMatch(/text\/markdown/);
    expect(download.headers['content-disposition']).toMatch(/attachment/);
    expect(download.headers['cache-control']).toMatch(/private/);
    expect(download.body).toContain('# Balance notes');
    expect(download.body).toContain('Coins start at 100');

    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${orgId}/docs/${docId}/download`)).statusCode,
    ).toBe(404);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/docs/${docId}`)).statusCode).toBe(
      404,
    );
  });
});
