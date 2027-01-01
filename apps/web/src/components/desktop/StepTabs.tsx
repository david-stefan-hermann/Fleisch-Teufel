import type { KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type Step =
  | {
      id: string;
      title: string;
      /** Small beside the title (the last date). */
      meta: string;
      /** The second line. */
      sub: string;
      /** A mark, as "Heute". */
      mark?: string;
    }
  /** A gap between two steps, not to be chosen. */
  | { id: string; pause: string };

/** A cycle as tabs with two lines, a mark and the pauses between them. The arrow keys choose the neighbour. */
export function StepTabs({
  label,
  steps,
  value,
  onChange,
}: {
  label: string;
  steps: Step[];
  value: string;
  onChange: (id: string) => void;
}) {
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
    const next = tabs[tabs.indexOf(e.target as HTMLElement) + dir];
    if (!next) return;
    e.preventDefault();
    next.focus();
    next.click();
  }
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="flex min-w-0 items-stretch gap-1 overflow-x-auto overflow-y-hidden"
    >
      {steps.map((s) => {
        if ('pause' in s)
          return (
            <span key={s.id} className="flex items-center px-2 text-sm text-muted-foreground">
              {s.pause}
            </span>
          );
        const active = s.id === value;
        return (
          <Button
            key={s.id}
            variant="ghost"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            title={s.sub}
            onClick={() => onChange(s.id)}
            className={cn(
              'flex h-[46px] min-w-24 flex-col items-start justify-center gap-0 rounded-md border px-3 py-0 text-left font-normal',
              active ? 'border-primary bg-accent' : 'border-border bg-card hover:bg-muted',
            )}
          >
            <span className={cn('flex items-center gap-1.5 text-sm font-semibold', active && 'text-primary')}>
              {s.title}
              <span className="tabular text-xs font-normal text-muted-foreground">{s.meta}</span>
              {s.mark && (
                <span className="rounded-full bg-primary px-1.5 text-micro leading-4 font-semibold text-primary-foreground">
                  {s.mark}
                </span>
              )}
            </span>
            <span className="tabular text-xs whitespace-nowrap text-muted-foreground">{s.sub}</span>
          </Button>
        );
      })}
    </div>
  );
}
