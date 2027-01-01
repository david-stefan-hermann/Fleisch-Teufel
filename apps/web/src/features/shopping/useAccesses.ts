import { useCallback, useEffect, useState } from 'react';
import { ApiError, endpoints, type ShoppingAccess } from '@/lib/api';

export const accessName = (access: Pick<ShoppingAccess, 'name'>) => access.name || 'Ohne Namen';

type Accesses = ShoppingAccess[] | null | 'offline';
const without = (list: Accesses, id: string): Accesses =>
  Array.isArray(list) ? list.filter((a) => a.id !== id) : list;

/** The accesses of other programs to the shopping lists, as the server knows them; everything here needs it. */
export function useAccesses() {
  const [accesses, setAccesses] = useState<Accesses>(null);
  const load = useCallback(
    () =>
      endpoints.shoppingAccesses().then(
        (r) => setAccesses(r.tokens),
        // What is on the screen stays; only a first load without an answer says so.
        () => setAccesses((now) => now ?? 'offline'),
      ),
    [],
  );
  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [load]);

  return {
    accesses,
    /** The answer holds the token, this one time. `replaces`: the access that ends with it. */
    create: async (name: string, replaces?: string) => {
      try {
        const made = await endpoints.createShoppingAccess(name, replaces);
        if (replaces) setAccesses((list) => without(list, replaces));
        return made;
      } finally {
        // Also after a lost answer: an access that exists has to be seen, or nobody could end it.
        await load();
      }
    },
    revoke: async (access: Pick<ShoppingAccess, 'id'>) => {
      await endpoints.deleteShoppingAccess(access.id).catch((e: unknown) => {
        // Ended on another device already.
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      });
      setAccesses((list) => without(list, access.id));
    },
  };
}
