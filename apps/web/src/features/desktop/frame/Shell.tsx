import type { ISODate } from '@ft/shared';
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { use, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFeatures } from '@/app/session';
import { DeskPageContext, isDeskPath, SWAPPED_PATHS } from '@/app/desktopPlace';
import { DesktopPageTools } from '@/components/desktop/DesktopPage';
import { DragLayer } from '@/components/desktop/DragLayer';
import { useKeepScroll } from '@/components/desktop/keepScroll';
import { PageToolsContext } from '@/components/desktop/pageTools';
import { PeriodProvider, useDay, usePeriod } from '@/components/desktop/period';
import { useStored } from '@/lib/deskStore';
import { SideNav, SideNavGroup, SideNavItem, SideNavStatus } from '@/components/desktop/SideNav';
import { showsPeriod, startDesktopHistory } from '@/components/desktop/trail';
import { IconLight, IconNight, IconSidebarClose, IconSidebarOpen } from '@/components/icons';
import { useSyncView } from '@/components/SyncIndicator';
import { Button } from '@/components/ui/button';
import { DeskDataProvider, useDeskIfLoaded } from '@/features/desktop/data/deskData';
import { useToday } from '@/hooks/data';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { setThemePref, useAppearance } from '@/lib/appearance';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { shellKeys, type ShellKeyActions } from './keys';
import { addressOf, entryOf, GROUPS, pages, pagesFor } from './navigation';
import { pageBy, PanelContext, type DayPage } from './panel';
import { FirstSync } from './FirstSync';
import { ShellContext, type ShellApi } from './shellContext';
import { useShellLayers } from './ShellLayers';
import { skipLeftEntries } from './windowEntry';
// The history knows the choices of the photo pages before one shows.
import '../photos/state';
import '../trainingPlan/state';
import { NavClock } from '../trainingPlan/NavClock';

/** From this window width on the navigation shows its names, unless it is folded. */
const WIDE = '(min-width: 1400px)';

/**
 * The frame around the pages of a computer: with `desktop` the navigation on the left and the page beside it, in a narrow
 * window the page alone, as on a phone. The page keeps its place in the tree either way, so nothing typed is lost.
 */
export function Shell({ desktop, children }: { desktop: boolean; children: ReactNode }) {
  const today = useToday();
  const router = useRouter();
  const desk = useDeskShown();
  const [firstDay, setFirstDay] = useState<ISODate>();
  useEffect(() => startDesktopHistory(router), [router]);
  useEffect(() => skipLeftEntries(router), [router]);
  return (
    <PeriodProvider firstDay={firstDay} today={today}>
      <Frame desktop={desktop} desk={desk}>
        {/* Around the desktop pages alone: a page of the phone's app never pays for the whole diary. */}
        {desk ? (
          <DeskDataProvider>
            <FirstDay onKnown={setFirstDay} />
            {children}
          </DeskDataProvider>
        ) : (
          children
        )}
      </Frame>
    </PeriodProvider>
  );
}

/** Whether a desktop page stands beside the navigation: what the outlet renders, not the address, which is ahead of it. */
function useDeskShown(): boolean {
  const swapped = use(DeskPageContext);
  return useRouterState({
    select: ({ matches }) =>
      matches.some((m) => isDeskPath(m.fullPath)) ||
      (swapped && SWAPPED_PATHS.has(matches.at(-1)?.fullPath ?? '')),
  });
}

/** Hands the first day with data to the period, which stands above the pages. */
function FirstDay({ onKnown }: { onKnown: (day: ISODate) => void }) {
  const first = useDeskIfLoaded()?.firstDay;
  useEffect(() => {
    if (first !== undefined) onKnown(first);
  }, [first, onKnown]);
  return null;
}

function Frame({ desktop, desk, children }: { desktop: boolean; desk: boolean; children: ReactNode }) {
  const { api, openLogMenu, log, layers, panel, dayPage } = useShellLayers();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const wide = useMediaQuery(WIDE);
  const [folded, setFolded] = useStored('nav.closed', false);
  const narrow = folded || !wide;
  useKeepScroll(path);
  useKeys(desktop, path, api, openLogMenu, dayPage);
  // What is fixed to the window (toasts, the assistant) stands over the page, not over the navigation (`desktop.css`).
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    if (desktop) style.setProperty('--nav-w', narrow ? '4rem' : '14rem');
    return () => void style.removeProperty('--nav-w');
  }, [desktop, narrow]);
  const tools = useMemo(() => ({ openSearch: api.openPalette, log }), [api, log]);
  const frame = !desktop ? 'narrow' : desk ? 'desk' : 'phone';
  return (
    <ShellContext value={api}>
      <PageToolsContext value={tools}>
        {desktop && (
          <Navigation
            path={path}
            narrow={narrow}
            onFold={wide ? () => setFolded(!folded) : undefined}
            folded={folded}
          />
        )}
        <div
          data-frame={frame}
          data-phone={frame === 'phone' ? 'page' : undefined}
          className={cn(desktop ? 'relative min-h-dvh pl-[var(--nav-w)]' : 'contents')}
        >
          {frame === 'phone' && pages.some((p) => p.path === path) && (
            <div className="sticky top-0 z-31 h-0">
              <div
                data-page-tools=""
                className="absolute top-0 right-[var(--page-gap)] flex h-14 items-center gap-1.5"
              >
                <DesktopPageTools />
              </div>
            </div>
          )}
          <PanelContext value={panel}>
            <FirstSync on={desk}>{children}</FirstSync>
          </PanelContext>
        </div>
        {layers}
        {desktop && <DragLayer />}
      </PageToolsContext>
    </ShellContext>
  );
}

function useKeys(on: boolean, path: string, api: ShellApi, openLogMenu: () => void, dayPage: DayPage | null) {
  const navigate = useNavigate();
  const { step } = usePeriod();
  const { day } = useDay();
  const features = useFeatures();
  const actions: ShellKeyActions = {
    pages: pagesFor(features),
    search: api.openPalette,
    log: openLogMenu,
    help: api.openShortcuts,
    undo: notify.undoLast,
    go: (to) => void navigate({ ...addressOf(to, day), state: { tab: true } } as never),
    // Only the evaluating pages show the period; the diary pages by day, the plan by week.
    step: (dir) => {
      if (dayPage) dayPage.step(dir);
      else if (!pageBy(dir) && showsPeriod(path)) step(dir);
    },
  };
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => (on ? shellKeys(() => latest.current) : undefined), [on]);
}

function Navigation({
  path,
  narrow,
  folded,
  onFold,
}: {
  path: string;
  narrow: boolean;
  folded: boolean;
  /** Missing where the window decides. */
  onFold?: () => void;
}) {
  const { mode } = useAppearance();
  const active = entryOf(path);
  const own = pagesFor(useFeatures());
  const { day } = useDay();
  const Theme = mode === 'dark' ? IconLight : IconNight;
  const Fold = folded ? IconSidebarOpen : IconSidebarClose;
  const list = (group: string) =>
    own
      .filter((p) => p.group === group)
      .map((p) => (
        <SideNavItem
          key={p.path}
          {...addressOf(p.path, day)}
          title={p.title}
          icon={p.icon}
          narrow={narrow}
          active={p === active}
          end={p.path === '/training-plan' ? <NavClock /> : undefined}
        />
      ));
  return (
    <SideNav
      home="/overview"
      narrow={narrow}
      foot={
        <>
          {list('Einstellungen')}
          <span className={cn('flex items-center', narrow ? 'flex-col' : 'justify-end')}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={mode === 'dark' ? 'Helle Darstellung' : 'Dunkle Darstellung'}
              onClick={() => setThemePref(mode === 'dark' ? 'light' : 'dark')}
            >
              <Theme aria-hidden />
            </Button>
            {onFold && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={folded ? 'Navigation ausklappen' : 'Navigation einklappen'}
                onClick={onFold}
              >
                <Fold aria-hidden />
              </Button>
            )}
          </span>
        </>
      }
    >
      {GROUPS.map((g) => (
        <SideNavGroup
          key={g}
          title={g}
          narrow={narrow}
          head={g === 'Tag' ? <SyncLine narrow={narrow} /> : undefined}
        >
          {list(g)}
        </SideNavGroup>
      ))}
    </SideNav>
  );
}

/** The sync state in the words of the diary's cloud; a click syncs now. */
function SyncLine({ narrow }: { narrow: boolean }) {
  const { label, spinning, warn, Icon, syncNow } = useSyncView();
  return (
    <SideNavStatus label={label} icon={Icon} busy={spinning} warn={warn} narrow={narrow} onClick={syncNow} />
  );
}
