import type {
  AnnouncementLevelDto,
  KnownIssueAreaDto,
  KnownIssueStatusDto,
  ReportKindDto,
  ReportStatusDto,
} from '@luaflow/contracts';

// Words for trust statuses, shared by the dashboard and the public status page (server-safe).

export const REPORT_KIND_LABEL: Record<ReportKindDto, string> = {
  BUG: 'Bug',
  FEEDBACK: 'Feedback',
  IDEA: 'Idea',
};

export const REPORT_STATUS_LABEL: Record<ReportStatusDto, string> = {
  NEW: 'Received',
  TRIAGED: 'Looked at',
  PLANNED: 'Planned',
  FIXED: 'Fixed',
  WONT_FIX: 'Not planned',
  DUPLICATE: 'Duplicate',
};

export const ISSUE_STATUS_LABEL: Record<KnownIssueStatusDto, string> = {
  INVESTIGATING: 'Investigating',
  IDENTIFIED: 'Cause found',
  FIXING: 'Fix in progress',
  MONITORING: 'Fix out, watching',
  RESOLVED: 'Fixed',
};

export const ISSUE_STATUS_TONE: Record<KnownIssueStatusDto, 'ok' | 'warn' | 'danger' | 'accent'> = {
  INVESTIGATING: 'danger',
  IDENTIFIED: 'warn',
  FIXING: 'warn',
  MONITORING: 'accent',
  RESOLVED: 'ok',
};

export const ISSUE_AREA_LABEL: Record<KnownIssueAreaDto, string> = {
  DASHBOARD: 'Dashboard',
  AI: 'AI workspace',
  STUDIO_PLUGIN: 'Studio plugin',
  ROBLOX_CONNECTION: 'Roblox connection',
  INSIGHTS: 'Insights',
  GUARDIAN: 'Guardian',
  BILLING: 'Billing',
  SIGN_IN: 'Sign-in',
  WEBSITE: 'Website',
  OTHER: 'Other',
};

export const ANNOUNCEMENT_LEVEL_LABEL: Record<AnnouncementLevelDto, string> = {
  NEW: 'New',
  INFO: 'Note',
  MAINTENANCE: 'Maintenance',
  INCIDENT: 'Incident',
};
