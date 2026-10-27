import type { KnownIssueStatusDto, ReportStatusDto } from '@luaflow/contracts';
import { StatusDot, Tag } from '@/components/ui/misc';
import { ISSUE_STATUS_LABEL, ISSUE_STATUS_TONE, REPORT_STATUS_LABEL } from '@/lib/trust-labels';

export function IssueStatus({ status }: { status: KnownIssueStatusDto }) {
  return (
    <Tag>
      <StatusDot tone={ISSUE_STATUS_TONE[status]} pulse={status === 'INVESTIGATING'} />
      {ISSUE_STATUS_LABEL[status]}
    </Tag>
  );
}

const REPORT_TONE: Record<ReportStatusDto, 'ok' | 'warn' | 'idle' | 'accent'> = {
  NEW: 'idle',
  TRIAGED: 'accent',
  PLANNED: 'warn',
  FIXED: 'ok',
  WONT_FIX: 'idle',
  DUPLICATE: 'idle',
};

export function ReportStatus({ status }: { status: ReportStatusDto }) {
  return (
    <Tag>
      <StatusDot tone={REPORT_TONE[status]} />
      {REPORT_STATUS_LABEL[status]}
    </Tag>
  );
}
