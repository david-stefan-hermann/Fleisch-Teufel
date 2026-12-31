import { get } from '@ft/shared';
import type { KeyboardEvent, MouseEvent } from 'react';
import { IconDelete } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { isPlanDish, type PlannedEntry } from '@/db/plan';
import { useSubmitting } from '@/hooks/useSubmitting';
import { NO_VALUE } from '@/lib/format';
import { amountOf } from '../plan/week';
import { COLUMNS } from './columns';

/** The second click of a double-click lands on what moved under the pointer: it does nothing. */
const once = (run: () => void) => (e: MouseEvent) => {
  if (e.detail <= 1) run();
};

/**
 * Something planned and not logged, a suggestion in its meal. It is no entry: it is not marked, dragged, summed or
 * copied, and its keys are its own.
 */
export function PlannedRow({
  planned: p,
  badge,
  onLog,
  onRemove,
}: {
  planned: PlannedEntry;
  /** Its meal has entries too: the row says that it is planned. */
  badge: boolean;
  /** Absent for a coming day. */
  onLog?: () => Promise<unknown>;
  onRemove: () => Promise<unknown>;
}) {
  const { run, busy } = useSubmitting();
  const dish = isPlanDish(p);
  const remove = (row: HTMLElement | null) => {
    // The keyboard goes on with the next suggestion: a Delete there never reaches the marked entries.
    const all = [...(row?.closest('table')?.querySelectorAll<HTMLElement>('tr[data-suggestion]') ?? [])];
    const at = all.indexOf(row!);
    const next = all[at + 1] ?? all[at - 1];
    next?.querySelector<HTMLElement>('[data-remove]')?.focus();
    void run(onRemove);
  };
  // On both buttons: Delete there is this suggestion's, never the marked entries'; a held key acts once.
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (!e.repeat) remove(e.currentTarget.closest('tr'));
    } else if (e.key === 'Enter' && e.repeat) e.preventDefault();
  };
  return (
    <tr
      data-suggestion={p.entry.id}
      aria-label={`${p.name}, geplant`}
      className="text-muted-foreground [&>td]:h-11 [&>td]:border-b [&>td]:border-border/60"
    >
      <td className="pr-2 pl-4">
        <span className="flex min-w-0 items-center gap-2">
          <span className="line-clamp-2 min-w-0 break-words" title={p.name}>
            {p.name}
          </span>
          {dish && <span className="shrink-0 text-xs max-2xl:hidden">{amountOf(p)}</span>}
          {badge && <Badge variant="outline">geplant</Badge>}
        </span>
      </td>
      <td className="pr-1 text-right">
        {onLog && dish && (
          <Button
            variant="outline"
            size="sm"
            busy={busy}
            aria-label={`„${p.name}“ eintragen`}
            onClick={once(() => void run(onLog))}
            onKeyDown={onKeyDown}
          >
            Eintragen
          </Button>
        )}
      </td>
      {COLUMNS.map((c) => (
        <td key={c.code} className="px-1.5 text-right">
          {dish ? c.format(get(p.nutrients, c.code)) : NO_VALUE}
        </td>
      ))}
      <td className="pr-1.5 text-right">
        <Button
          variant="ghost"
          size="icon-sm"
          data-remove=""
          aria-label={`„${p.name}“ aus dem Plan entfernen`}
          title="Aus dem Plan entfernen"
          onKeyDown={onKeyDown}
          onClick={(e) => once(() => remove(e.currentTarget.closest('tr')))(e)}
        >
          <IconDelete aria-hidden />
        </Button>
      </td>
    </tr>
  );
}
