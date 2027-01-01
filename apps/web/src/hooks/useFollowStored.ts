import { useState } from 'react';

/**
 * A form stays open while a sync, "Rückgängig" or, on a computer, a card beside it changes what it shows: without unsaved
 * changes it takes over (`adopt`), else what was typed stays. `stored` and `form` say the same thing in the same way (a
 * JSON text). Parts that are saved on their own follow on their own: one call each.
 */
export function useFollowStored(stored: string, form: string, adopt: () => void): void {
  const [base, setBase] = useState(stored);
  if (stored === base) return;
  setBase(stored);
  if (form === base) adopt();
}
