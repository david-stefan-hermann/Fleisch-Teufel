import { useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { amountChange, changesAmount } from '@/db/groupDraft';
import { fmtGrams, fmtKcal } from '@/lib/format';

type Amounts = Parameters<typeof amountChange>[0];

/**
 * „„…“ aktualisieren“ of a saved meal from ingredients at hand (the diary group page, the review of an
 * analysis): when the total amount would change by much (`changesAmount`: probably a portion was logged, not
 * the whole meal), it asks first. `saved` is null without a saved meal; `items` is empty while the update leaves
 * its ingredients alone (only a photo to take over), then it asks nothing.
 */
export function useAmountCheck(
  saved: { name: string; items: Amounts } | null,
  items: Amounts,
  update: (name: string) => void | Promise<boolean | void>,
): { onUpdate: () => void; dialog: ReactNode } {
  const change = saved && items.length > 0 ? amountChange(items, saved.items) : null;
  const amount = change && changesAmount(change) ? change : null;
  const [asking, setAsking] = useState(false);
  // An undo in a toast can take the difference back under the open question: it goes with it.
  if (asking && !amount) setAsking(false);
  const fmt = amount?.unit === 'kcal' ? fmtKcal : fmtGrams;
  return {
    onUpdate: () => {
      if (amount) setAsking(true);
      else if (saved) void update(saved.name);
    },
    dialog: amount && saved && (
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`„${saved.name}“ aktualisieren?`}
        description={`Die Gesamtmenge ändert sich von ${fmt(amount.from)} auf ${fmt(amount.to)}.`}
        confirmLabel="Aktualisieren"
        onConfirm={() => update(saved.name)}
      />
    ),
  };
}
