import { Link, useRouter, type LinkProps } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { AppLogo } from '@/components/AppLogo';
import type { IconType } from '@/components/icons';
import { Spinner } from '@/components/Spinner';
import { rowClass } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { scrollToTop } from './keepScroll';

/**
 * The navigation of the desktop variant (model: `TabBar`): fixed on the left, `--nav-w` wide (224 px, `narrow` 64 px with the
 * icons alone). Logo at the top, groups that scroll, `foot` at the lower edge.
 */
export function SideNav({
  home,
  narrow,
  foot,
  children,
}: {
  /** Where the logo leads. */
  home: LinkProps['to'];
  narrow: boolean;
  foot: ReactNode;
  children: ReactNode;
}) {
  return (
    <nav
      aria-label="Hauptnavigation"
      data-shell-nav=""
      className="fixed inset-y-0 left-0 z-40 flex w-[var(--nav-w)] flex-col border-r border-border/70 bg-card"
    >
      <Link
        to={home}
        state={{ tab: true }}
        aria-label="Fleisch-Teufel, zur Übersicht"
        className={cn(
          'flex h-[var(--topbar-h)] shrink-0 items-center gap-2.5 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset',
          narrow ? 'justify-center' : 'px-4',
        )}
      >
        <AppLogo size={30} />
        {!narrow && <span className="text-base font-semibold tracking-tight">Fleisch-Teufel</span>}
      </Link>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">{children}</div>
      <div className="border-t border-border/70 p-2">{foot}</div>
    </nav>
  );
}

/** Pages that belong together: under a title, `narrow` under a line; `head` stands in its place. */
export function SideNavGroup({
  title,
  head,
  narrow,
  children,
}: {
  title: string;
  head?: ReactNode;
  narrow: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mb-2">
      {head ??
        (narrow ? (
          <hr className="mx-3 mb-2 border-border/70" />
        ) : (
          <h2 className="px-3 pt-1 pb-1 text-xs font-semibold text-muted-foreground">{title}</h2>
        ))}
      {children}
    </div>
  );
}

/** A page. Every page keeps its scroll position; a click on the one that is open leads to its top. */
export function SideNavItem({
  to,
  search,
  title,
  icon: Icon,
  narrow,
  active,
  end,
}: {
  to: LinkProps['to'];
  search?: LinkProps['search'];
  title: string;
  icon: IconType;
  narrow: boolean;
  /** The page that shows belongs to this entry. */
  active: boolean;
  /** A short text that runs along (a timer), narrow under the icon. */
  end?: ReactNode;
}) {
  const router = useRouter();
  function again(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const here = router.latestLocation;
    const next = router.buildLocation({ to, search } as LinkProps);
    if (here.pathname !== next.pathname) return;
    e.preventDefault();
    if (here.href !== next.href) void router.navigate({ to, search, resetScroll: false } as never);
    scrollToTop();
  }
  return (
    <Link
      to={to}
      search={search}
      state={{ tab: true }}
      activeOptions={{ exact: true, includeSearch: false }}
      aria-current={active ? 'page' : undefined}
      data-active={active || undefined}
      title={narrow ? title : undefined}
      aria-label={narrow ? title : undefined}
      onClick={again}
      className={cn(
        rowClass,
        'relative h-11 min-h-0 rounded-md py-0 text-sm font-medium text-muted-foreground hover:text-foreground data-active:bg-accent data-active:text-primary',
        narrow ? 'justify-center px-0' : 'px-3',
      )}
    >
      <Icon className="size-5 shrink-0" aria-hidden />
      {!narrow && <span className="truncate">{title}</span>}
      {end != null && end !== false && (
        <span
          data-nav-end=""
          className={cn(
            'tabular text-xs font-semibold text-primary',
            narrow ? 'absolute inset-x-0 bottom-0 text-center text-micro leading-3' : 'ml-auto',
          )}
        >
          {end}
        </span>
      )}
    </Link>
  );
}

/** One small line with a state (synced, offline) that a click renews. */
export function SideNavStatus({
  label,
  icon: Icon,
  busy,
  warn,
  narrow,
  onClick,
}: {
  label: string;
  icon: IconType;
  busy: boolean;
  warn: boolean;
  narrow: boolean;
  onClick: () => void;
}) {
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        aria-label={label}
        title={label}
        onClick={onClick}
        className={cn(
          'flex h-6 w-full gap-1.5 text-xs font-normal after:inset-y-0',
          narrow ? 'justify-center px-0' : 'justify-start px-3 has-[>svg]:px-3',
          warn ? 'text-warn-text' : 'text-muted-foreground',
        )}
      >
        {busy ? <Spinner size={4} /> : <Icon className="size-4" aria-hidden />}
        {!narrow && <span className="truncate">{label}</span>}
      </Button>
      <span role="status" className="sr-only">
        {warn ? label : ''}
      </span>
    </>
  );
}
