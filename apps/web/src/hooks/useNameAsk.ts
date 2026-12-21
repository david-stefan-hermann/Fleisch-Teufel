import { useState } from 'react';

/**
 * The open state of a page's `NameTitle` (plan 2026-12-koepfe-ein-menue, H4): a tap on the title opens
 * "Umbenennen"; `ask()` opens the same dialog from the page's "Speichern" of a new record without a name,
 * then it reads `saveLabel` ("Meal speichern") and `asking` is true, so the page's `onRename` saves after
 * writing the name. The three editors (meal, training, own food) share it, so a new record is named the
 * same way everywhere.
 */
export function useNameAsk(saveLabel: string) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  return {
    /** The dialog was opened by "Speichern": confirming names the record and saves it. */
    asking,
    ask: () => {
      setAsking(true);
      setOpen(true);
    },
    /** Spread onto `NameTitle`. */
    title: {
      open,
      onOpenChange: (o: boolean) => {
        // A tap on the title opens it as "Umbenennen" again.
        if (o) setAsking(false);
        setOpen(o);
      },
      asking: asking ? saveLabel : null,
    },
  };
}
