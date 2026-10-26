import type { Metadata } from 'next';
import { PageHeader } from '@/components/site/prose';
import { getRuleCatalog } from '@/lib/sample-report';

export const metadata: Metadata = { title: 'Rule reference' };

const CATEGORY_ORDER = ['monetization', 'security', 'reliability', 'performance', 'quality'];
const CATEGORY_LABEL: Record<string, string> = {
  monetization: 'Monetization',
  security: 'Security',
  reliability: 'Reliability',
  performance: 'Performance',
  quality: 'Quality',
};

export default function RulesPage() {
  const rules = getRuleCatalog();
  return (
    <>
      <PageHeader
        eyebrow="Reference"
        title="Rule reference"
        lead={`Guardian currently runs ${rules.length} rules. Each rule is versioned: when a rule changes, its version changes, so you can tell whether a new finding comes from your code or from the rule.`}
      />
      <div className="mt-12 space-y-12">
        {CATEGORY_ORDER.map((category) => {
          const inCategory = rules.filter((rule) => rule.category === category);
          if (inCategory.length === 0) {
            return null;
          }
          return (
            <section key={category} aria-labelledby={`cat-${category}`}>
              <h2
                id={`cat-${category}`}
                className="font-mono text-2xs tracking-[0.14em] text-fg-3 uppercase"
              >
                {CATEGORY_LABEL[category] ?? category} · {inCategory.length}
              </h2>
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {inCategory.map((rule) => (
                  <li key={rule.id} id={rule.id} className="scroll-mt-20 py-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h3 className="text-sm font-medium text-fg">{rule.title}</h3>
                      <code className="font-mono text-2xs text-fg-3">
                        {rule.id}@{rule.version}
                      </code>
                    </div>
                    <p className="mt-2 max-w-3xl text-sm leading-6 text-fg-2">{rule.description}</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
