import { useCallback, useMemo, useState } from 'react';

/**
 * Which rows of a list show what they unfold (`PhotoThumbs`): one at a time, opening one closes the other. Only while
 * photos are being `choosing` several may be open, all of them with `unfoldAll`; afterwards it is the one from before.
 */
export function useUnfolded(choosing: boolean) {
  const [one, setOne] = useState<string | null>(null);
  const [many, setMany] = useState<ReadonlySet<string> | null>(null);
  if (!choosing && many) setMany(null);
  const unfolded = useMemo<ReadonlySet<string>>(
    () => many ?? new Set(one === null ? [] : [one]),
    [many, one],
  );
  const toggle = useCallback(
    (id: string) => {
      if (!choosing) return setOne((now) => (now === id ? null : id));
      const next = new Set(unfolded);
      if (!next.delete(id)) next.add(id);
      setMany(next);
    },
    [choosing, unfolded],
  );
  return { unfolded, toggle, unfoldAll: useCallback((ids: readonly string[]) => setMany(new Set(ids)), []) };
}
