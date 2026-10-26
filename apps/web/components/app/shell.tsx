'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronsUpDown, LogOut, Menu, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { DropdownMenu, Dialog } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { LogoMark } from '@/components/brand';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useMe, useOrgs } from '@/lib/queries';
import { NAV_GROUPS } from './nav';
import { useOrg } from './org-context';
import { VerifyEmailBanner } from './verify-banner';

const menuItem =
  'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-fg-2 outline-none data-[highlighted]:bg-surface-3 data-[highlighted]:text-fg';
const menuContent =
  'z-50 min-w-56 rounded-md bg-surface-2 p-1 shadow-[0_12px_32px_rgb(0_0_0/0.5)] hairline data-[state=open]:animate-fade-up';

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-signal px-3 py-2 text-signal-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-bg-subtle lg:flex">
        <SidebarContents />
      </aside>
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line bg-bg-subtle lg:hidden">
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            <Dialog.Close className="absolute top-3 right-3 rounded-md p-1.5 text-fg-3 hover:text-fg">
              <X className="size-4" aria-hidden />
              <span className="sr-only">Close navigation</span>
            </Dialog.Close>
            <SidebarContents onNavigate={() => setMobileOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-fg-2 hover:bg-surface-2 hover:text-fg"
          >
            <Menu className="size-4" aria-hidden />
            <span className="sr-only">Open navigation</span>
          </button>
          <LogoMark />
        </div>
        <VerifyEmailBanner />
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}

function SidebarContents({ onNavigate }: { onNavigate?: () => void }) {
  const inDrawer = Boolean(onNavigate);
  const { href } = useOrg();
  const pathname = usePathname();
  return (
    <>
      <div className={cn('p-3', inDrawer && 'pr-12')}>
        <WorkspaceSwitcher />
      </div>
      <nav aria-label="Workspace" className="flex-1 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((group, index) => (
          <div key={group.label ?? index} className={cn(index > 0 && 'mt-5')}>
            {group.label ? (
              <p className="mb-1 px-2 font-mono text-2xs tracking-[0.12em] text-fg-3 uppercase">
                {group.label}
              </p>
            ) : null}
            <ul className="space-y-px">
              {group.items.map((item) => {
                const target = href(item.path);
                const active = item.path === '' ? pathname === target : pathname.startsWith(target);
                return (
                  <li key={item.path}>
                    <Link
                      href={target}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'group flex h-8 items-center gap-2.5 rounded-md px-2 text-sm text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg',
                        active && 'bg-surface-2 text-fg shadow-[inset_2px_0_0_var(--color-signal)]',
                      )}
                    >
                      <item.icon
                        className={cn(
                          'size-4 text-fg-3 group-hover:text-fg-2',
                          active && 'text-fg',
                        )}
                        aria-hidden
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.soon ? (
                        <span className="font-mono text-[10px] tracking-wide text-fg-3 uppercase">
                          Soon
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <UserMenu />
      </div>
    </>
  );
}

function WorkspaceSwitcher() {
  const { org, role } = useOrg();
  const orgs = useOrgs();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-surface-2 focus-visible:bg-surface-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-3 font-display text-xs font-semibold text-fg hairline">
          {org.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-fg">{org.name}</span>
          <span className="block text-2xs text-fg-3 capitalize">{role.toLowerCase()}</span>
        </span>
        <ChevronsUpDown className="size-3.5 text-fg-3" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className={menuContent}>
          <DropdownMenu.Label className="px-2 py-1.5 font-mono text-2xs tracking-[0.12em] text-fg-3 uppercase">
            Workspaces
          </DropdownMenu.Label>
          {(orgs.data ?? []).map((item) => (
            <DropdownMenu.Item key={item.org.id} asChild className={menuItem}>
              <Link href={`/app/${item.org.slug}`}>
                <span className="flex-1 truncate">{item.org.name}</span>
                {item.org.id === org.id ? (
                  <Check className="size-3.5 text-signal" aria-hidden />
                ) : null}
              </Link>
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/app/new">
              <Plus className="size-3.5" aria-hidden />
              New workspace
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function UserMenu() {
  const me = useMe();
  const { csrfToken, href } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = me.data?.user;
  async function logout() {
    try {
      await apiFetch('/auth/logout', { method: 'POST', csrfToken });
    } finally {
      queryClient.clear();
      router.replace('/login');
    }
  }
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-surface-2 focus-visible:bg-surface-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs font-medium text-fg-2 hairline">
          {(user?.displayName ?? '?').slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-fg">{user?.displayName}</span>
          <span className="block truncate text-2xs text-fg-3">{user?.email}</span>
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" sideOffset={6} className={menuContent}>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/settings#sessions')}>Sessions and security</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/docs">Documentation</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={menuItem} onSelect={() => void logout()}>
            <LogOut className="size-3.5" aria-hidden />
            Log out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
