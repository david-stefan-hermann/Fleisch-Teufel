import { Fragment, useCallback, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { IconSearch, type IconType } from '@/components/icons';
import { MarqueeText } from '@/components/MarqueeText';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface PickItem {
  key: string;
  label: string;
  detail?: ReactNode;
  icon?: IconType;
  /** At the right end: a key or a value. */
  end?: ReactNode;
  group?: string;
  onPick: () => void;
}

/**
 * A search field with its matches for the keyboard: the first match is chosen, arrows go through the list, Enter takes it,
 * the focus stays in the field (combobox after WAI-ARIA). The base of the command palette.
 */
export function PickList({
  label,
  placeholder,
  query,
  onQuery,
  items,
  empty,
  className,
  initial,
  onActive,
}: {
  label: string;
  placeholder: string;
  query: string;
  onQuery: (q: string) => void;
  items: readonly PickItem[];
  empty: string;
  className?: string;
  /** The key that is chosen before anything is typed or pressed, and shown. */
  initial?: string;
  /** What the keys or the pointer chose: for a preview beside the list. */
  onActive?: (key: string) => void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ query: string; at: number | null }>({ query, at: null });
  // A new search begins at its first match again.
  if (state.query !== query) setState({ query, at: null });
  const start = query ? -1 : items.findIndex((i) => i.key === initial);
  const at = Math.min(state.at ?? Math.max(0, start), Math.max(0, items.length - 1));
  // The list begins at the choice it was opened with.
  const reveal = useCallback((el: HTMLDivElement | null) => {
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
  }, []);
  const choose = (next: number) => {
    setState({ query, at: next });
    const key = items[next]?.key;
    if (key !== undefined) onActive?.(key);
  };
  const move = (to: number) => {
    const next = (to + items.length) % Math.max(1, items.length);
    choose(next);
    list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') move(at + 1);
    else if (e.key === 'ArrowUp') move(at - 1);
    else if (e.key === 'Enter') items[at]?.onPick();
    else return;
    e.preventDefault();
  };
  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="relative shrink-0 border-b border-border p-3">
        <IconSearch
          className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          autoFocus
          role="combobox"
          aria-label={label}
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={items[at] ? `${id}-${at}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={onKey}
          className="pl-9"
        />
      </div>
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        className="min-h-0 flex-1 overflow-y-auto p-2"
      >
        {items.map((item, i) => (
          <Fragment key={item.key}>
            {item.group && item.group !== items[i - 1]?.group && (
              <p role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                {item.group}
              </p>
            )}
            <div
              id={`${id}-${i}`}
              role="option"
              data-index={i}
              aria-selected={i === at}
              ref={i === start ? reveal : undefined}
              onPointerMove={() => i !== at && choose(i)}
              onPointerDown={(e) => e.preventDefault()}
              onClick={item.onPick}
              className={cn(
                'flex min-h-11 cursor-pointer [contain-intrinsic-size:auto_44px] [content-visibility:auto] items-center gap-3 rounded-md px-3 py-1.5 text-sm',
                i === at && 'bg-accent',
              )}
            >
              {item.icon && <item.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <MarqueeText text={item.label} className="min-w-0 font-medium" />
              {item.detail && (
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{item.detail}</span>
              )}
              {item.end && (
                <span className="tabular ml-auto flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  {item.end}
                </span>
              )}
            </div>
          </Fragment>
        ))}
        {items.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">{empty}</p>}
      </div>
    </div>
  );
}
