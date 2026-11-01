// Prints the INSERT for a new policy_documents version from packages/contracts/src/legal-documents.ts.
// Usage: pnpm --filter @luaflow/contracts build && node scripts/policy-migration-sql.mjs > <migration>.sql
// Then change the ids, versions and effective_at below for the new version.
import { createHash } from 'node:crypto';
import {
  TERMS_OF_SERVICE,
  DATA_USE_POLICY,
  legalDocumentMarkdown,
  SEEDED_POLICY_VERSIONS,
} from '../packages/contracts/dist/index.js';
const rows = [
  [
    '0196a8c0-4000-7000-8000-00000000a005',
    'TERMS',
    SEEDED_POLICY_VERSIONS.TERMS,
    'Terms of service',
    TERMS_OF_SERVICE,
  ],
  [
    '0196a8c0-4000-7000-8000-00000000a006',
    'DATA_USE',
    SEEDED_POLICY_VERSIONS.DATA_USE,
    'Data Use Policy',
    DATA_USE_POLICY,
  ],
];
let sql = `-- Terms of service and Data Use Policy after legal review (2026-10-31): contact email, copyright complaints,
-- general terms, EU/UK withdrawal right, parental consent duty for SDK games, processing terms for player data. Bodies are generated from packages/contracts/src/legal-documents.ts
-- (scripts/policy-migration-sql.mjs); legal-documents.test.ts fails if this file and that source differ.
-- Publishing a new version makes every member re-accept on their next visit.

INSERT INTO "policy_documents" ("id", "kind", "version", "content_hash", "title", "body", "effective_at") VALUES
`;
sql +=
  rows
    .map(([id, kind, version, title, doc]) => {
      const body = legalDocumentMarkdown(doc);
      if (body.includes('$$')) throw new Error('dollar quote in body');
      const hash = createHash('sha256').update(body, 'utf8').digest('hex');
      return `(\n  '${id}',\n  '${kind}',\n  '${version}',\n  '${hash}',\n  '${title}',\n  $$${body}$$,\n  TIMESTAMPTZ '2026-10-31 23:00:00+00'\n)`;
    })
    .join(',\n') + ';\n';
process.stdout.write(sql);
