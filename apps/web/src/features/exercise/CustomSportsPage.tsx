import { DEFAULT_WEIGHT_KG, pinnedFirst, type CustomExerciseType } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { IconAdd, IconOwnSport } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { EmptyState, Page } from '@/components/Page';
import { Button } from '@/components/ui/button';
import type { SportPaste } from '@/db/clipboard';
import { pinKey } from '@/db/pins';
import { ListPasteMenu } from '@/features/more/ListPasteMenu';
import { useToday, useTrainingWeight } from '@/hooks/data';
import { usePinIndex, usePinSnapshot } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { compareByName, fmt2 } from '@/lib/format';
import { notify } from '@/lib/notify';
import { DEFAULT_SPORT_VALUES, ownTypeOption } from './training';
import { CustomTypeDialog, deleteSportWithUndo } from './TrainingFields';

/**
 * Mehr → Eigene Sportarten, the twin of `/custom-foods`: pinned first, then by name; a tap changes a sport in
 * its dialog, swipe left deletes with undo, swipe right copies it with the values a sport starts with (as an own
 * food at its default portion), a rest and a pull pins it; the head's ⋯ pastes
 * a copied sport as a new one.
 */
export function CustomSportsPage() {
  const db = useDb();
  const weight = useTrainingWeight(useToday())?.kg ?? DEFAULT_WEIGHT_KG;
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex, { weightKg: weight });
  const atShow = usePinSnapshot(pinIndex, 'mount');
  /** The sport whose dialog is open, null for a new one, undefined while it is closed. */
  const [editing, setEditing] = useState<CustomExerciseType | null | undefined>(undefined);
  /** What a new one starts with: the pasted sport, null for an empty dialog. */
  const [pasted, setPasted] = useState<SportPaste | null>(null);
  const openNew = (start: SportPaste | null) => {
    setPasted(start);
    setEditing(null);
  };
  const byName = useLiveQuery(
    async () => (await db.exerciseTypes.filter((t) => !t.deleted).toArray()).sort(compareByName),
    [db],
  );
  const sports =
    byName &&
    atShow &&
    pinnedFirst(byName, (t) =>
      atShow.keys.has(pinKey({ kind: 'sport', ref: t.id })) ? { name: t.name, uses: 0, lastAt: null } : null,
    );
  return (
    <Page
      title="Eigene Sportarten"
      back="/more"
      withTabBar={false}
      actions={<ListPasteMenu list="sports" onPasteSport={openNew} />}
      footer={
        <Button size="lg" onClick={() => openNew(null)}>
          <IconAdd aria-hidden /> Neue Sportart
        </Button>
      }
    >
      {sports?.length === 0 && <EmptyState icon={<IconOwnSport />} title="Noch keine eigenen Sportarten" />}
      <ItemList onPage label="Eigene Sportarten">
        {sports?.map((t) => (
          <ItemRow
            key={t.id}
            onOpen={() => setEditing(t)}
            title={t.name}
            value={{ value: fmt2(t.met), unit: 'MET' }}
            onPage
            {...swipe.sport(ownTypeOption(t), DEFAULT_SPORT_VALUES)}
            deleteLabel={`${t.name} löschen`}
            onDelete={() => deleteSportWithUndo(db, t)}
          />
        ))}
      </ItemList>
      <CustomTypeDialog
        open={editing !== undefined}
        onOpenChange={(o) => !o && setEditing(undefined)}
        sport={editing}
        defaultName={pasted?.name}
        defaultMet={pasted?.met}
        onCreated={(_id, name) => notify.success(`„${name}“ gespeichert`)}
      />
    </Page>
  );
}
