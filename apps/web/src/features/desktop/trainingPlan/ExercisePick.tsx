/**
 * Searching an exercise: the suggestions of the page and below them the whole 3D collection. What the keys or the
 * pointer reach runs at the left as a preview; a click or Enter takes it.
 */
import { useState } from 'react';
import { PickList, type PickItem } from '@/components/desktop/PickList';
import { matches, useCatalog, type CatalogEntry } from '@/lib/exerciseCatalog';
import { ExerciseWindow } from './ExerciseWindow';

export interface Suggestion {
  key: string;
  label: string;
  group: string;
  clip: string | null;
  onPick: () => void;
}

export function ExercisePick({
  title,
  suggestions,
  current = null,
  onCatalog,
  onClose,
}: {
  title: string;
  /** For what is typed, trimmed. */
  suggestions?: (query: string, catalog: readonly CatalogEntry[] | null | undefined) => Suggestion[];
  /** The clip shown, and chosen in the list, before anything is reached. */
  current?: string | null;
  onCatalog: (entry: CatalogEntry) => void;
  onClose: () => void;
}) {
  const catalog = useCatalog();
  const [query, setQuery] = useState('');
  const [look, setLook] = useState<string | null>(null);
  const q = query.trim();
  const own = suggestions?.(q, catalog) ?? [];
  const found = (catalog ?? []).filter((e) => !q || matches(e.words, q));
  const clips = new Map<string, string | null>([
    ...own.map((s) => [s.key, s.clip] as const),
    ...found.map((e) => [e.id, e.id] as const),
  ]);
  const items: PickItem[] = [
    ...own,
    ...found.map((e) => ({ key: e.id, label: e.name, group: 'Sammlung', onPick: () => onCatalog(e) })),
  ];
  // Only without suggestions: Enter takes the first of them else.
  const initial = !q && !own.length && current ? current : undefined;
  const clip =
    look !== null ? (clips.get(look) ?? null) : (current ?? clips.get(items[0]?.key ?? '') ?? null);
  return (
    <ExerciseWindow title={title} clip={clip} onClose={onClose}>
      <PickList
        className="h-full"
        label="Übung suchen oder neu"
        placeholder="Übung suchen oder neu"
        query={query}
        onQuery={(next) => {
          setQuery(next);
          setLook(null);
        }}
        items={items}
        initial={initial}
        onActive={setLook}
        empty="Keine Übung gefunden"
      />
    </ExerciseWindow>
  );
}
