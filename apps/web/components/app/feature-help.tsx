'use client';

import { InfoTip } from '@/components/dash/hint';
import Link from 'next/link';

/** Short in-context help: an (i) tooltip, with a docs link inside it. */
export interface FeatureHelpInfo {
  title: string;
  body: string;
  /** A path under /docs. */
  href: string;
}

export function FeatureHelp({ help }: { help: FeatureHelpInfo }) {
  return (
    <InfoTip title={help.title} side="bottom">
      <span className="block text-tip-fg/90">{help.body}</span>
      <Link
        href={help.href}
        className="mt-1.5 inline-block font-medium text-tip-fg underline underline-offset-2"
      >
        Learn more
      </Link>
    </InfoTip>
  );
}
