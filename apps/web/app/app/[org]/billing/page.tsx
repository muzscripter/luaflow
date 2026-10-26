'use client';

import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/ui/misc';

export default function BillingPage() {
  const { can } = useOrg();
  return (
    <>
      <PageHeader title="Billing" description="Plan and payment details for this workspace." />
      <PageBody>
        <div className="max-w-3xl space-y-6">
          <Panel
            title="Current plan"
            actions={<span className="font-mono text-2xs text-fg-2">EARLY ACCESS</span>}
          >
            <p className="font-display text-3xl font-semibold">$0</p>
            <p className="mt-2 text-sm text-fg-2">
              Everything available today is free during early access. There is no payment method on
              file, so nothing can be charged.
            </p>
            <p className="mt-4 text-sm text-fg-2">
              Paid plans will be announced before they launch.{' '}
              <Link href="/pricing" className="text-fg underline underline-offset-4">
                See pricing
              </Link>
            </p>
          </Panel>
          <Panel title="Payment method">
            <p className="text-sm text-fg-3">
              {can('billing.manage')
                ? 'Not needed during early access.'
                : 'Only the workspace owner can manage billing.'}
            </p>
          </Panel>
        </div>
      </PageBody>
    </>
  );
}
