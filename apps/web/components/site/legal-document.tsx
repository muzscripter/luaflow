import type { LegalDocument } from '@luaflow/contracts';
import { LEGAL_DRAFT_NOTICE } from '@luaflow/contracts';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { PageHeader, Prose } from '@/components/site/prose';

/** Renders `**bold**`, `` `code` `` and `[label](/path)` or `[label](mailto:…@shiplua.com)` from the shared legal text. */
function inline(text: string): ReactNode[] {
  const parts = text.split(
    /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:\/[a-z-]*|mailto:[a-z]+@shiplua\.com)\))/g,
  );
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }
    const link = /^\[([^\]]+)\]\((\/[a-z-]*|mailto:[a-z]+@shiplua\.com)\)$/.exec(part);
    if (link?.[2]?.startsWith('mailto:')) {
      return (
        <a key={index} href={link[2]}>
          {link[1]}
        </a>
      );
    }
    if (link) {
      return (
        <Link key={index} href={link[2] ?? '/'}>
          {link[1]}
        </Link>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

/** A legal page: the same blocks that are stored, hashed and accepted (see @luaflow/contracts). */
export function LegalDocumentPage({ doc }: { doc: LegalDocument }) {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader eyebrow="Legal" title={doc.title} lead={`${doc.summary} ${doc.updated}.`} />
      <Prose className="mt-10">
        <p className="rounded-md bg-bg-subtle px-3 py-2 text-sm text-fg-2 hairline not-prose">
          {LEGAL_DRAFT_NOTICE}
        </p>
        {doc.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            {section.blocks.map((block, index) =>
              'p' in block ? (
                <p key={index}>{inline(block.p)}</p>
              ) : (
                <ul key={index}>
                  {block.ul.map((item) => (
                    <li key={item}>{inline(item)}</li>
                  ))}
                </ul>
              ),
            )}
          </section>
        ))}
      </Prose>
    </div>
  );
}
