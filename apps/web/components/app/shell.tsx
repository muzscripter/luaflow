'use client';

import { CreditLimitPrompt } from '@/components/billing/credits-meter';
import { PendingBetaNotice } from '@/components/billing/pending-beta-notice';
import { X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Dialog, Tooltip } from 'radix-ui';
import { DialogOverlay } from '@/components/ui/dialog';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AgentPanel, useAgentPanelAvailable } from '@/components/ai/agent-dock';
import { useAskBrain } from '@/components/ai/use-ask-brain';
import { KeyboardShortcuts } from './keyboard-shortcuts';
import { ChartAskProvider } from '@/components/dash/chart-ask';
import { SetupBanner } from '@/components/app/setup-banner';
import { AnnouncementBanner } from '@/components/trust/announcement-banner';
import { ReportProblemDialog } from '@/components/trust/report-problem';
import { OnboardingTour } from './onboarding-tour';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { cn } from '@/lib/cn';
import { CommandPalette } from './command-palette';
import { ResizeHandle } from './resize-handle';
import { StudioSignInPrompt } from './studio-sign-in-prompt';
import {
  AI_DEFAULT,
  AI_MAX,
  AI_MIN,
  SIDEBAR_DEFAULT,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  SIDEBAR_RAIL,
  ShellLayoutProvider,
  useShellLayout,
} from './shell-layout';
import { SidebarContents } from './sidebar';
import { TopBar, TrailProvider } from './top-bar';
import { DesktopHint } from './desktop-hint';
import { useRecentlyViewedRecorder } from '@/lib/use-recently-viewed';
import { useReturnFocus } from '@/lib/use-return-focus';

/*
 * The app's frame, after Linear's desktop app: a sidebar that is full, an icon rail or a phone
 * drawer; an inset page panel with a compact top bar; and the agent as a resizable panel beside
 * the page. Focus mode hides everything but the page.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ShellLayoutProvider>
      <TrailProvider>
        <Tooltip.Provider delayDuration={400} skipDelayDuration={200}>
          <Frame>{children}</Frame>
        </Tooltip.Provider>
      </TrailProvider>
    </ShellLayoutProvider>
  );
}

/** Records page visits for ⌘K; must sit under TrailProvider + org context. */
function RecentVisitRecorder() {
  useRecentlyViewedRecorder();
  return null;
}

/** The narrowest the page panel gets beside the sidebar and agent panel on a desktop layout. */
const PAGE_MIN = 440;

const subscribeResize = (onChange: () => void) => {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
};

/** Window width; on the server, wide enough that saved widths are used as they are. */
function useViewportWidth() {
  return useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth,
    () => 4096,
  );
}

function Frame({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const returnFocus = useReturnFocus(mobileOpen);
  const layout = useShellLayout();
  const agentAvailable = useAgentPanelAvailable();
  const askBrain = useAskBrain();
  const chartAsk = useMemo(() => (askBrain ? { ask: askBrain } : null), [askBrain]);
  // The AI workspace, Agents and inbox fill the panel exactly, so their composers stay in view.
  const fill = /^\/app\/[^/]+\/(ai|agents|inbox)$/.test(usePathname());
  const showAgent = agentAvailable && layout.aiOpen && !layout.focus;
  // Saved widths come from whatever screen they were set on: fit them to this one so the page
  // always keeps at least PAGE_MIN.
  const viewport = useViewportWidth();
  const sidebarMax = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, Math.floor(viewport * 0.25)));
  const sidebarWidth = layout.collapsed ? SIDEBAR_RAIL : Math.min(layout.sidebarWidth, sidebarMax);
  const aiMax = Math.max(AI_MIN, Math.min(AI_MAX, viewport - sidebarWidth - PAGE_MIN - 8));
  const aiWidth = Math.min(layout.aiWidth, aiMax);

  return (
    <ChartAskProvider value={chartAsk}>
      <div className="app-frame flex min-h-dvh bg-frame lg:h-dvh lg:overflow-hidden">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-fg px-3 py-2 text-bg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        {layout.focus ? null : (
          <aside
            aria-label="Sidebar"
            style={{ width: sidebarWidth }}
            className="app-sidebar relative z-10 hidden h-dvh min-h-0 shrink-0 flex-col transition-[width] duration-150 ease-out lg:flex"
          >
            <SidebarContents rail={layout.collapsed} />
            {layout.collapsed ? null : (
              <ResizeHandle
                label="Sidebar width"
                side="right"
                width={sidebarWidth}
                min={SIDEBAR_MIN}
                max={sidebarMax}
                onResize={layout.setSidebarWidth}
                onReset={() => layout.setSidebarWidth(SIDEBAR_DEFAULT)}
              />
            )}
          </aside>
        )}
        <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
          <Dialog.Portal>
            <DialogOverlay className="lg:hidden" />
            <Dialog.Content
              data-sheet=""
              onCloseAutoFocus={returnFocus}
              aria-describedby={undefined}
              className="app-frame app-sidebar fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line bg-frame lg:hidden"
            >
              <Dialog.Title className="sr-only">Navigation</Dialog.Title>
              <Dialog.Close className="absolute top-3 right-3 rounded-md p-1.5 text-fg-3 hover:text-fg">
                <X className="size-4" aria-hidden />
                <span className="sr-only">Close navigation</span>
              </Dialog.Close>
              <SidebarContents onNavigate={() => setMobileOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        {/* The page sits in an inset panel on the darker frame, like Linear. */}
        <div
          className={cn(
            'app-panel flex min-w-0 flex-1 bg-bg lg:my-2 lg:mr-2 lg:overflow-hidden lg:rounded-xl lg:shadow-[0_0_0_1px_var(--color-line)]',
            layout.focus && 'lg:m-0 lg:rounded-none lg:shadow-none',
          )}
        >
          <div
            id="app-panel"
            className={cn(
              // relative: screen-reader-only text deep in a long page is positioned against this
              // panel, so it can no longer stretch the window below the app frame.
              'relative isolate flex min-w-0 flex-1 flex-col lg:overflow-y-auto scrollbar-thin',
              fill && 'h-dvh lg:h-auto',
            )}
          >
            <div aria-hidden className="app-aura" />
            <TopBar onOpenMenu={() => setMobileOpen(true)} />
            <CreditLimitPrompt />
            {layout.focus ? null : (
              <>
                <PendingBetaNotice />
                <SetupBanner />
                <AnnouncementBanner />
                <DesktopHint />
              </>
            )}
            <main id="main" className={cn('min-w-0 flex-1', fill && 'flex min-h-0 flex-col')}>
              {children}
            </main>
          </div>
          {showAgent ? (
            <aside
              style={{ width: aiWidth }}
              className="relative hidden shrink-0 border-l border-line lg:block"
            >
              <ResizeHandle
                label="Agent panel width"
                side="left"
                width={aiWidth}
                min={AI_MIN}
                max={aiMax}
                onResize={layout.setAiWidth}
                onReset={() => layout.setAiWidth(AI_DEFAULT)}
              />
              <AgentPanel onClose={() => layout.setAiOpen(false)} />
            </aside>
          ) : null}
        </div>
        <RecentVisitRecorder />
        <CommandPalette />
        <KeyboardShortcuts />
        {/* Opened by the palette's "New task", so it works with the sidebar hidden too. */}
        <NewTaskDialog hotkey={false} openEvent trigger={<span hidden />} />
        <ReportProblemDialog />
        <OnboardingTour />
        <StudioSignInPrompt />
      </div>
    </ChartAskProvider>
  );
}
