import { useState, type ReactNode } from 'react';
import { DisclosureRow } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';

/**
 * The saved things of an "Eigene" search tab (meals in the food search, trainings in the training search):
 * a section that opens and closes, with their count in its row and the way to a new one ("Neues …") above
 * the list. Open at first; closed or open is remembered per device under `storageKey`.
 */
export function SavedSection({
  title,
  count,
  storageKey,
  add,
  children,
}: {
  title: string;
  /** Undefined while loading. */
  count: number | undefined;
  storageKey: string;
  /** The `DashedAddButton` "Neues …"; none where a new one would leave the flow. */
  add?: ReactNode;
  /** The list (`ItemList onPage` with its `empty` line). */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => readOpen(storageKey));
  const toggle = (next: boolean) => {
    setOpen(next);
    writeOpen(storageKey, next);
  };
  return (
    <Collapsible open={open} onOpenChange={toggle} className="mb-4">
      <DisclosureRow>
        {title}
        {count === undefined ? '' : ` (${count})`}
      </DisclosureRow>
      <CollapsibleContent>
        {add && <div className="mb-2">{add}</div>}
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

function readOpen(key: string): boolean {
  try {
    return localStorage.getItem(key) !== '0';
  } catch {
    return true;
  }
}
function writeOpen(key: string, open: boolean) {
  try {
    localStorage.setItem(key, open ? '1' : '0');
  } catch {
    /* private mode: just not remembered */
  }
}
