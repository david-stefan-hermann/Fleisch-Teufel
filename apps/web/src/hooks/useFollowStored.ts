import { useState } from 'react';
import { useInPageCard } from '@/lib/pageFrame';

/**
 * A form in a card of the desktop variant (`PageCard`) stays open while the cards beside it, "Rückgängig" or a sync change
 * what it shows: without unsaved changes it takes over (`adopt`), else what was typed stays. `stored` and `form` say the
 * same thing in the same way (a JSON text). Does nothing on a page of its own.
 */
export function useFollowStored(stored: string, form: string, adopt: () => void): void {
  const inCard = useInPageCard();
  const [base, setBase] = useState(stored);
  if (!inCard || stored === base) return;
  setBase(stored);
  if (form === base) adopt();
}
