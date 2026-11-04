import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { AiToolsPanel } from './ai-tools';
import SettingsPage from '../../app/app/[org]/settings/page';

const navigation = vi.hoisted(() => ({ tab: 'ai' }));
vi.mock('@/components/app/ai-tools', () => import('./ai-tools'));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/app/studio/settings',
  useSearchParams: () => new URLSearchParams({ tab: navigation.tab }),
}));
vi.mock('@luaflow/contracts', () => ({ ORG_ICON_MAX_BYTES: 1024, ORG_ICON_TYPES: [] }));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: { items: [] } }),
  useMutation: () => ({}),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('@/components/app/org-context', () => ({
  useOrg: () => ({ org: { id: 'studio', slug: 'studio' }, can: () => false }),
}));
vi.mock('@/components/ui/confirm-dialog', () => ({ useConfirm: () => vi.fn() }));
vi.mock('@/components/app/ai-setup-steps', () => ({
  AiSetupSteps: () => createElement('p', null, 'Pick your tool'),
}));
// Reproduce a previously folded AI tools panel: its body is not mounted.
vi.mock('@/components/ui/collapsible-panel', () => ({ CollapsiblePanel: () => null }));
vi.mock('@/components/ui/misc', () => ({
  Panel: ({ children }: { children: ReactNode }) => createElement('section', null, children),
  StatusDot: () => null,
  Tag: () => null,
}));
vi.mock('@/components/app/form-error', () => ({ FormError: () => null }));
vi.mock('@/components/app/access-state', () => ({ AccessState: () => null }));
vi.mock('@/components/app/setup-gate', () => ({ useSetupGate: () => ({ blocked: false }) }));
vi.mock('@/components/app/work-log', () => ({ AutoTasksSetting: () => null }));
vi.mock('@/components/app/cli-ai-mode', () => ({ CliAiMode: () => null }));
vi.mock('@/components/app/query-state', () => ({ QueryState: () => null }));
vi.mock('@/components/states', () => ({ LoadingState: () => null }));
vi.mock('@/components/ui/button', () => ({ Button: () => null }));
vi.mock('@/components/ui/copy-field', () => ({ CopyBlock: () => null }));
vi.mock('@/components/ui/field', () => ({
  Field: () => null,
  Input: () => null,
  Select: () => null,
}));
vi.mock('@/lib/api', () => ({ ApiError: class {}, apiFetch: vi.fn() }));
vi.mock('@/lib/cn', () => ({ cn: () => '' }));
vi.mock('@/lib/format', () => ({ formatDateTime: vi.fn(), timeAgo: vi.fn() }));
vi.mock('@/lib/form', () => ({ formText: vi.fn() }));
vi.mock('@/lib/mcp-setup', () => ({
  CLIENTS: [],
  SHELL_LABEL: { windows: 'Windows', unix: 'macOS' },
}));
vi.mock('@/components/app/page-header', () => ({
  PageHeader: () => null,
  PageBody: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/components/app/studio-plugin', () => ({
  StudioInstallPanel: () => null,
  StudioSessionsPanel: () => null,
}));
vi.mock('@/components/app/studio-icon', () => ({ StudioIcon: () => null }));
vi.mock('@/components/app/assistant-settings', () => ({ AssistantSettingsPanel: () => null }));
vi.mock('@/components/app/sign-in-methods', () => ({ SignInMethodsPanel: () => null }));
vi.mock('@/components/app/passkeys', () => ({ PasskeysPanel: () => null }));
vi.mock('@/components/app/two-step', () => ({ TwoStepSignIn: () => null }));
vi.mock('@/components/ui/segmented-tabs', () => ({ SegmentedTabs: () => null }));
vi.mock('@/components/settings/agent-persona', () => ({ AgentPersona: () => null }));
vi.mock('@/components/settings/ai-defaults', () => ({ AiDefaults: () => null }));
vi.mock('@/components/settings/ai-improvement', () => ({ AiImprovementSettings: () => null }));
vi.mock('@/components/settings/plan-settings', () => ({ PlanSettingsPanel: () => null }));
vi.mock('@/components/settings/notification-settings', () => ({
  NotificationSettings: () => null,
}));
vi.mock('@/components/settings/delete-account', () => ({ DeleteAccount: () => null }));
vi.mock('@/components/settings/account-credentials', () => ({ AccountCredentials: () => null }));
vi.mock('@/components/settings/active-sessions', () => ({ ActiveSessions: () => null }));
vi.mock('@/components/settings/profile-settings', () => ({ ProfileSettings: () => null }));
vi.mock('@/components/settings/display-settings', () => ({ DisplaySettings: () => null }));
vi.mock('@/lib/queries', () => ({ keys: {} }));

it('shows setup without opening a remembered folded panel or Advanced', () => {
  const html = renderToStaticMarkup(createElement(AiToolsPanel));
  expect(html).toContain('Pick your tool');
  expect(html.indexOf('Pick your tool')).toBeLessThan(html.indexOf('<details'));
  expect(html).toContain('Advanced: tokens, own key, all tools');
});

it.each(['ai', 'studio'])('mounts setup once on the %s settings tab', (tab) => {
  navigation.tab = tab;
  const html = renderToStaticMarkup(createElement(SettingsPage));
  expect(html.match(/Pick your tool/g)).toHaveLength(1);
});
