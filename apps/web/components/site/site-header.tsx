'use client';

import { ChevronDown, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NavigationMenu } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { LogoMark } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useSessionName } from './use-session-name';

/** Primary links shown in the centred bar (~5). */
const PRIMARY = [
  { href: '/features', label: 'Features' },
  { href: '/market', label: 'Market' },
  { href: '/experiences', label: 'Experiences' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/docs', label: 'Docs' },
] as const;

/** Remaining destinations — still reachable from the More menu and mobile sheet. */
const MORE = [
  { href: '/security', label: 'Security' },
  { href: '/research', label: 'Intelligence Lab' },
  { href: '/docs/ai-tools', label: 'AI, MCP and editors' },
  { href: '/roadmap', label: 'Roadmap' },
  { href: '/contact', label: 'Contact' },
] as const;

const ALL = [...PRIMARY, ...MORE];

function matches(pathname: string, href: string): boolean {
  if (href.includes('#')) return false;
  return pathname === href || pathname.startsWith(href + '/');
}

/** Only the most specific matching item is active, so /docs/ai-tools never lights up Docs too. */
function linkActive(pathname: string, href: string): boolean {
  if (!matches(pathname, href)) return false;
  return !ALL.some((item) => item.href.length > href.length && matches(pathname, item.href));
}

/** One box for every desktop nav item, link or the More trigger, so labels share a baseline. */
const NAV_ITEM =
  'group relative inline-flex min-h-11 items-center rounded-md px-2.5 text-[13px] leading-none text-fg-2 transition-colors hover:text-fg';

/** The hover/active underline under a nav label. */
function NavUnderline({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-x-2.5 bottom-1 h-px origin-left bg-fg transition-transform duration-200',
        active
          ? 'scale-x-100'
          : 'scale-x-0 group-hover:scale-x-100 group-data-[state=open]:scale-x-100',
      )}
    />
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const moreActive = MORE.some((item) => linkActive(pathname, item.href));
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const session = useSessionName();
  const signedIn = typeof session === 'string';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close the menu after navigation only, so a tap made while the page hydrates is not undone.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname;
      setOpen(false);
    }
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
      <div
        className={cn(
          'site-header-glass mx-auto grid h-12 max-w-[1200px] grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-full px-3 transition-[background-color,box-shadow,backdrop-filter] duration-200 sm:h-14 sm:gap-3 sm:px-4',
          // Floating gloss pill: translucent glass, no full-width scroll border.
          scrolled || open
            ? 'bg-bg/70 shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_8px_32px_-12px_rgb(0_0_0/0.55)] backdrop-blur-xl backdrop-saturate-150'
            : 'bg-white/[0.03] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] backdrop-blur-md',
        )}
      >
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 justify-self-start rounded-sm"
          aria-label="shipLua home"
        >
          <LogoMark className="size-6" />
          <span className="text-[15px] font-semibold tracking-[-0.025em]">shipLua</span>
        </Link>

        <NavigationMenu.Root className="relative hidden min-w-0 justify-self-center lg:flex">
          <NavigationMenu.List className="flex items-center gap-0.5">
            {PRIMARY.map((item) => {
              const active = linkActive(pathname, item.href);
              return (
                <NavigationMenu.Item key={item.href}>
                  <NavigationMenu.Link asChild>
                    <Link href={item.href} className={cn(NAV_ITEM, active && 'text-fg')}>
                      {item.label}
                      <NavUnderline active={active} />
                    </Link>
                  </NavigationMenu.Link>
                </NavigationMenu.Item>
              );
            })}
            <NavigationMenu.Item className="relative">
              <NavigationMenu.Trigger
                className={cn(NAV_ITEM, 'gap-1 data-[state=open]:text-fg', moreActive && 'text-fg')}
              >
                More
                <ChevronDown
                  className="size-3.5 transition-transform duration-200 group-data-[state=open]:rotate-180"
                  aria-hidden
                />
                <NavUnderline active={moreActive} />
              </NavigationMenu.Trigger>
              <NavigationMenu.Content className="absolute top-full left-1/2 z-50 mt-2 min-w-[220px] -translate-x-1/2">
                <ul className="overflow-hidden rounded-xl bg-bg/95 p-1.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08),0_16px_40px_-16px_rgb(0_0_0/0.7)] backdrop-blur-xl">
                  {MORE.map((item) => (
                    <li key={item.href}>
                      <NavigationMenu.Link asChild>
                        <Link
                          href={item.href}
                          className={cn(
                            'flex min-h-11 items-center rounded-lg px-3 text-[13px] text-fg-2 transition-colors hover:bg-white/[0.05] hover:text-fg',
                            linkActive(pathname, item.href) && 'bg-white/[0.04] text-fg',
                          )}
                        >
                          {item.label}
                        </Link>
                      </NavigationMenu.Link>
                    </li>
                  ))}
                </ul>
              </NavigationMenu.Content>
            </NavigationMenu.Item>
          </NavigationMenu.List>
        </NavigationMenu.Root>

        <div
          className={cn(
            'hidden items-center justify-self-end gap-2 transition-opacity duration-200 lg:flex',
            // Hold the buttons back until we know whether you're signed in, so a signed-in
            // visitor never sees "Sign in" flash first.
            session === undefined && 'opacity-0',
          )}
        >
          {signedIn ? (
            <Button asChild variant="primary" size="md">
              <Link href="/app">Continue to dashboard</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="md">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button
                asChild
                variant={pathname === '/download' ? 'secondary' : 'primary'}
                size="md"
              >
                <Link href="/signup">Start free</Link>
              </Button>
            </>
          )}
        </div>

        <Button
          variant="ghost"
          size="icon"
          className="col-start-3 size-11 justify-self-end lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X /> : <Menu />}
        </Button>
      </div>

      {open ? (
        <nav
          id="mobile-nav"
          aria-label="Main"
          className="mx-auto mt-2 max-w-[1200px] overflow-hidden rounded-2xl bg-bg/90 px-3 pt-2 pb-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)] backdrop-blur-xl lg:hidden"
        >
          {ALL.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center rounded-md px-2 text-sm text-fg-2 hover:bg-surface-2 hover:text-fg"
            >
              {item.label}
            </Link>
          ))}
          {signedIn ? (
            <Button asChild variant="primary" size="lg" className="mt-3 min-h-11 w-full">
              <Link href="/app">Continue to dashboard</Link>
            </Button>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button asChild variant="secondary" size="lg" className="min-h-11">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button
                asChild
                variant={pathname === '/download' ? 'secondary' : 'primary'}
                size="lg"
                className="min-h-11"
              >
                <Link href="/signup">Start free</Link>
              </Button>
            </div>
          )}
        </nav>
      ) : null}
    </header>
  );
}
