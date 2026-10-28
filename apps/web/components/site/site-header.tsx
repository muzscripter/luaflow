'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Wordmark } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useSessionName } from './use-session-name';

const NAV = [
  { href: '/features', label: 'Features' },
  { href: '/#market', label: 'Market' },
  { href: '/experiences', label: 'Experiences' },
  { href: '/#agents', label: 'AI agents' },
  { href: '/security', label: 'Security' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/docs', label: 'Docs' },
  { href: '/roadmap', label: 'Roadmap' },
  { href: '/research', label: 'Lab' },
  { href: '/contact', label: 'Contact' },
];

export function SiteHeader() {
  const pathname = usePathname();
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
    <header
      className={cn(
        'sticky top-0 z-40 transition-[background-color,border-color] duration-200',
        // Scrolled: clear glass that lets the page show through, with a light top edge.
        open
          ? 'border-b border-white/[0.08] bg-bg/85 backdrop-blur-xl backdrop-saturate-150'
          : scrolled
            ? 'border-b border-white/[0.07] bg-white/[0.03] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] backdrop-blur-xl backdrop-saturate-150'
            : 'border-b border-transparent',
      )}
    >
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="shrink-0 rounded-sm" aria-label="shipLua home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 xl:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'rounded-md px-2 py-1.5 text-[13px] text-fg-2 transition-colors hover:text-fg',
                (pathname === item.href ||
                  (item.href !== '/' &&
                    !item.href.includes('#') &&
                    pathname.startsWith(item.href + '/'))) &&
                  'text-fg',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div
          className={cn(
            'ml-auto hidden items-center gap-2 transition-opacity duration-200 xl:flex',
            // Hold the buttons back until we know whether you're signed in, so a signed-in
            // visitor never sees "Log in" flash first.
            session === undefined && 'opacity-0',
          )}
        >
          {signedIn ? (
            <Button asChild variant="primary" size="md">
              <Link href="/app">Open workspace</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="md">
                <Link href="/login">Log in</Link>
              </Button>
              <Button asChild variant="primary" size="md">
                <Link href="/signup">Get started</Link>
              </Button>
            </>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto xl:hidden"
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
          className="border-t border-line px-4 pt-2 pb-4 xl:hidden"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              // In-page links (/#section) keep the pathname, so close the menu on the tap itself.
              onClick={() => setOpen(false)}
              className="block rounded-md px-2 py-2.5 text-sm text-fg-2 hover:bg-surface-2 hover:text-fg"
            >
              {item.label}
            </Link>
          ))}
          {signedIn ? (
            <Button asChild variant="primary" size="lg" className="mt-3 w-full">
              <Link href="/app">Open workspace</Link>
            </Button>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button asChild variant="secondary" size="lg">
                <Link href="/login">Log in</Link>
              </Button>
              <Button asChild variant="primary" size="lg">
                <Link href="/signup">Get started</Link>
              </Button>
            </div>
          )}
        </nav>
      ) : null}
    </header>
  );
}
