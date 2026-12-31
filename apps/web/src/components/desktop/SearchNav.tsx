import { useEffect, useRef, type ReactNode } from 'react';
import type { IconType } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { SearchField } from '@/components/SearchField';
import { RowButton } from '@/components/tappable';
import { TeufelIcon } from '@/components/TeufelIcon';
import { useAppearance } from '@/lib/appearance';
import type { TeufelIconName } from '@/lib/teufelIcons';
import { cn } from '@/lib/utils';
import { pickState } from './pick';

export interface SearchNavItem {
  key: string;
  label: string;
  icon: IconType;
  /** Instead of the icon while the devil icons are on. */
  teufel?: TeufelIconName;
  /** Shown beside the navigation. */
  current: boolean;
  onOpen: () => void;
}

/**
 * The areas of a page beside their cards: a card that stays in sight while the page scrolls, on top the search, below it the
 * areas or what the search found. The one shown has the red frame of everything chosen.
 */
export function SearchNav({
  label,
  searchLabel,
  query,
  onQuery,
  items,
  scrollKey,
}: {
  label: string;
  searchLabel: string;
  query: string;
  onQuery: (query: string) => void;
  items: readonly SearchNavItem[];
  /** Where a long list keeps its place (`keepScroll`). */
  scrollKey: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const current = items.find((i) => i.current)?.key;
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  return (
    <nav
      aria-label={label}
      className="sticky top-[calc(var(--topbar-h)+var(--page-gap))] flex max-h-[var(--page-fill)] w-66 shrink-0 flex-col overflow-clip rounded-lg border border-border/70 bg-card shadow-card"
    >
      <div className="shrink-0 border-b border-border/70 p-3">
        <SearchField label={searchLabel} placeholder="Suchen" value={query} onChange={onQuery} />
      </div>
      <div
        ref={list}
        data-keep-scroll={scrollKey}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"
      >
        {items.length === 0 && <EmptyState compact title="Keine Treffer" />}
        <ul role="list">
          {items.map((item) => (
            <li key={item.key}>
              <RowButton
                aria-current={item.current ? 'true' : undefined}
                {...pickState({ chosen: item.current })}
                onClick={item.onOpen}
                className={cn(
                  'min-h-11 gap-2.5 rounded-md px-2 py-0 text-sm',
                  item.current && 'font-semibold text-primary',
                )}
              >
                <Picture {...item} />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </RowButton>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

function Picture({ icon: Icon, teufel, current }: SearchNavItem): ReactNode {
  const { teufelIcons } = useAppearance();
  return (
    <span className="grid size-6 shrink-0 place-items-center">
      {teufel && teufelIcons ? (
        <TeufelIcon name={teufel} className="size-6 text-primary" />
      ) : (
        <Icon className={cn('size-4.5', current ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
      )}
    </span>
  );
}
