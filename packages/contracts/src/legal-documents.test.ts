import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  COOKIE_POLICY,
  DATA_USE_POLICY,
  LEGAL_DRAFT_NOTICE,
  PRIVACY_POLICY,
  REFUND_POLICY,
  TERMS_OF_SERVICE,
  legalDocumentMarkdown,
} from './legal-documents.js';
import { SEEDED_POLICY_VERSIONS } from './policies.js';

const migration = readFileSync(
  new URL(
    '../../db/prisma/migrations/20261031200000_policy_text_v2/migration.sql',
    import.meta.url,
  ),
  'utf8',
);

describe('legal documents', () => {
  it.each([
    ['TERMS', TERMS_OF_SERVICE, SEEDED_POLICY_VERSIONS.TERMS],
    ['DATA_USE', DATA_USE_POLICY, SEEDED_POLICY_VERSIONS.DATA_USE],
  ] as const)(
    'the %s text people read is the text stored for acceptance',
    (_kind, doc, version) => {
      const body = legalDocumentMarkdown(doc);
      const hash = createHash('sha256').update(body, 'utf8').digest('hex');
      expect(migration).toContain(`'${version}',\n  '${hash}',`);
      expect(migration).toContain(`$$${body}$$`);
    },
  );

  it('marks every stored copy as a draft until a lawyer has reviewed it', () => {
    for (const doc of [
      TERMS_OF_SERVICE,
      DATA_USE_POLICY,
      PRIVACY_POLICY,
      COOKIE_POLICY,
      REFUND_POLICY,
    ]) {
      expect(legalDocumentMarkdown(doc).startsWith('DRAFT')).toBe(true);
    }
    expect(LEGAL_DRAFT_NOTICE).toMatch(/lawyer/);
  });

  it('only links to shipLua pages and shipLua addresses, with balanced inline markup', () => {
    for (const doc of [
      TERMS_OF_SERVICE,
      DATA_USE_POLICY,
      PRIVACY_POLICY,
      COOKIE_POLICY,
      REFUND_POLICY,
    ]) {
      const text = legalDocumentMarkdown(doc);
      for (const [, href] of text.matchAll(/\]\(([^)]*)\)/g)) {
        expect(href).toMatch(/^(\/[a-z-]*|mailto:[a-z]+@shiplua\.com)$/);
      }
      for (const line of text.split('\n')) {
        expect((line.match(/\*\*/g) ?? []).length % 2).toBe(0);
        expect((line.match(/`/g) ?? []).length % 2).toBe(0);
      }
    }
  });
});
