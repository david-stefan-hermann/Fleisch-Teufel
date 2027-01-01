import type {
  CustomExerciseType,
  CustomFood,
  ExerciseEntry,
  ExerciseTemplate,
  Meal,
  ProgressPhoto,
  ShoppingList,
  WeightEntry,
} from '@ft/shared';
import { get, N, shoppingListName, trainingItemsOf, trainingSummary, type ISODate } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconDelete } from '@/components/icons';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { HeadMenu } from '@/components/HeadMenu';
import { SavedPicture } from '@/components/SavedPicture';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { Page, Section, SectionTextAction } from '@/components/Page';
import { Button } from '@/components/ui/button';
import {
  purgeRecords,
  TRAINING_TABLE,
  trashedFoods,
  trashedMeals,
  trashedProgressPhotos,
  trashedShoppingLists,
  trashedSports,
  trashedSteps,
  trashedTrainings,
  trashedWeights,
  type TrashItem,
} from '@/db/trash';
import { readShoppingCounts } from '@/db/shopping';
import { restoreRecord, type TrashTable } from '@/db/write';
import { useSubmitting } from '@/hooks/useSubmitting';
import { useToday } from '@/hooks/data';
import { useTrashedTraining } from '@/hooks/trainingPlan';
import {
  fmt0,
  fmt2,
  fmtDate,
  fmtDateOf,
  fmtIngredients,
  fmtPhotoWhen,
  fmtShoppingCounts,
  fmtWeekdayDot,
} from '@/lib/format';
import { ProgressImage } from '@/features/progress/photos/ProgressImage';
import { revealItem } from '@/features/progress/photos/parts';
import { useRevealed } from '@/features/progress/photos/reveal';
import { matchesTrash } from './trashSearch';
import { TrainingTrashSection } from './TrainingTrashSection';
import { trainingRowText } from './trainingTrash';
import { SearchField } from '@/components/SearchField';

/** Rows shown per section; older tombstones stay in the database (and are purged with the section). */
const LIMIT = 100;

const fmtEntries = (n: number) => `${fmt0(n)}\u00a0${n === 1 ? 'Eintrag' : 'Einträge'}`;

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * "gelöscht am 19.12.": the year only when it is not this year's. With the 40 px "Wiederherstellen"
 * and a photo before the text, a row on a 390 px screen has about 115 px for its lines; the full
 * date did not fit and was cut off, though it is what the row is about.
 */
export function deletedOn(updatedAt: number, today: ISODate): string {
  const d = new Date(updatedAt);
  const date =
    String(d.getFullYear()) === today.slice(0, 4)
      ? `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.`
      : fmtDateOf(updatedAt);
  return `gelöscht am\u00a0${date}`;
}

/**
 * The grey lines of a row: what the record held (cut off when too long), then the deletion date on a
 * line of its own that wraps rather than being cut.
 */
function TrashLines({ detail, updatedAt, today }: { detail?: string; updatedAt: number; today: ISODate }) {
  return (
    <>
      {detail && <span className="block truncate">{detail}</span>}
      <span className="tabular block whitespace-normal">{deletedOn(updatedAt, today)}</span>
    </>
  );
}

const itemsOf = (table: TrashTable, rows: readonly { id: string }[] | undefined): TrashItem[] =>
  (rows ?? []).map(({ id }) => ({ table, id }));

export function TrashPage() {
  const db = useDb();
  const allWeights = useLiveQuery(() => trashedWeights(db), [db]);
  const allFoods = useLiveQuery(() => trashedFoods(db), [db]);
  const allMeals = useLiveQuery(() => trashedMeals(db), [db]);
  const allSports = useLiveQuery(() => trashedSports(db), [db]);
  const allTrainings = useLiveQuery(() => trashedTrainings(db), [db]);
  const allSteps = useLiveQuery(() => trashedSteps(db), [db]);
  const allPhotos = useLiveQuery(() => trashedProgressPhotos(db), [db]);
  const allLists = useLiveQuery(() => trashedShoppingLists(db), [db]);
  const allTraining = useTrashedTraining();
  const listCounts = useLiveQuery(() => readShoppingCounts(db), [db]);
  const revealed = useRevealed();
  const today = useToday();
  const { run, busy, active } = useSubmitting();
  const [query, setQuery] = useState('');
  /** The rows "Endgültig löschen" asks about (fixed when the dialog opens, kept while it closes). */
  const [purging, setPurging] = useState<TrashItem[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const askPurge = (items: TrashItem[]) => {
    setPurging(items);
    setConfirmOpen(true);
  };

  const weights = allWeights?.filter((w) => matchesTrash(query, [w.date, fmtDate(w.date), fmt2(w.kg)]));
  const steps = allSteps?.filter((e) => matchesTrash(query, [e.date, fmtDate(e.date), fmt0(e.steps ?? 0)]));
  const foods = allFoods?.filter((f) => matchesTrash(query, [f.name, f.brand ?? '', f.barcode ?? '']));
  const meals = allMeals?.filter((m) => matchesTrash(query, [m.name]));
  const sports = allSports?.filter((t) => matchesTrash(query, [t.name]));
  const trainings = allTrainings?.filter((t) =>
    matchesTrash(query, [t.name, trainingSummary(trainingItemsOf(t))]),
  );
  const photos = allPhotos?.filter((p) =>
    matchesTrash(query, [
      p.date,
      fmtDate(p.date),
      fmtWeekdayDot(p.date),
      p.takenAt.slice(11, 16),
      p.pose ?? '',
    ]),
  );
  const lists = allLists?.filter((l) => matchesTrash(query, [shoppingListName(l)]));
  const training = allTraining?.filter((item) => {
    const { title, detail } = trainingRowText(item);
    return matchesTrash(query, [title, detail, item.planName ?? '']);
  });
  // A plan that still holds finished trainings stays: without it they could not be reached.
  const purgeableTraining = (training ?? []).flatMap((i): TrashItem[] =>
    i.kind === 'plan' && !i.purgeable ? [] : [{ table: TRAINING_TABLE[i.kind], id: i.id }],
  );
  const visible = [
    ...purgeableTraining,
    ...itemsOf('weightEntries', weights),
    ...itemsOf('exerciseEntries', steps),
    ...itemsOf('customFoods', foods),
    ...itemsOf('meals', meals),
    ...itemsOf('exerciseTypes', sports),
    ...itemsOf('exerciseTemplates', trainings),
    ...itemsOf('shoppingLists', lists),
    ...itemsOf('progressPhotos', photos),
  ];
  const searching = query.trim() !== '';

  async function restoreWeight(w: WeightEntry) {
    await restoreRecord(db, 'weightEntries', w.id);
    notify.success(`Gewicht vom ${fmtDate(w.date)} wiederhergestellt`);
  }
  async function restoreSteps(e: ExerciseEntry) {
    await restoreRecord(db, 'exerciseEntries', e.id);
    notify.success(`Schritte vom ${fmtDate(e.date)} wiederhergestellt`);
  }
  async function restoreFood(f: CustomFood) {
    if (await restoreRecord(db, 'customFoods', f.id)) notify.success(`„${f.name}“ wiederhergestellt`);
  }
  async function restoreMeal(m: Meal) {
    await restoreRecord(db, 'meals', m.id);
    notify.success(`„${m.name}“ wiederhergestellt`);
  }
  async function restoreSport(t: CustomExerciseType) {
    if (await restoreRecord(db, 'exerciseTypes', t.id)) notify.success(`„${t.name}“ wiederhergestellt`);
  }
  async function restoreTraining(t: ExerciseTemplate) {
    await restoreRecord(db, 'exerciseTemplates', t.id);
    notify.success(`„${t.name}“ wiederhergestellt`);
  }
  async function restoreList(l: ShoppingList) {
    await restoreRecord(db, 'shoppingLists', l.id);
    notify.success(`„${shoppingListName(l)}“ wiederhergestellt`);
  }
  async function restorePhoto(p: ProgressPhoto) {
    await restoreRecord(db, 'progressPhotos', p.id);
    notify.success(`Foto vom ${fmtWeekdayDot(p.date)} wiederhergestellt`);
  }
  async function purge() {
    const n = await purgeRecords(db, purging);
    notify.success(`${fmtEntries(n)} endgültig gelöscht`);
  }

  /** "Alle löschen" in a section's title row, only while it has rows. */
  const purgeSection = (table: TrashTable, rows: readonly { id: string }[] | undefined, label: string) =>
    rows && rows.length > 0 ? (
      <SectionTextAction
        variant="ghost-destructive"
        disabled={busy}
        onClick={() => askPurge(itemsOf(table, rows))}
        aria-label={`${label} alle löschen`}
      >
        Alle löschen
      </SectionTextAction>
    ) : undefined;

  /** The grey line of an empty section (also while a search finds nothing there). */
  const empty = (title: string) => (searching ? 'Keine Treffer' : title);

  const restoreAction = (label: string, restore: () => Promise<void>) => (
    <RowAction
      disabled={busy}
      busy={active === label}
      onClick={() => void run(restore, label)}
      aria-label={label}
    >
      Wiederherstellen
    </RowAction>
  );

  return (
    <Page
      title="Papierkorb"
      back="/more"
      withTabBar={false}
      headerExtra={
        <SearchField label="Papierkorb durchsuchen" placeholder="Suchen" value={query} onChange={setQuery} />
      }
      actions={
        <Button
          variant="ghost-destructive"
          size="icon"
          disabled={busy || visible.length === 0}
          onClick={() => askPurge(visible)}
          aria-label="Papierkorb leeren"
        >
          <IconDelete />
        </Button>
      }
    >
      {/* Only with something in it, as "Schritte". */}
      {allTraining && allTraining.length > 0 && (
        <TrainingTrashSection
          items={training ?? []}
          searching={searching}
          limit={LIMIT}
          busy={busy}
          active={active}
          run={run}
          onPurge={() => askPurge(purgeableTraining)}
        />
      )}

      <Section title="Gewicht" action={purgeSection('weightEntries', weights, 'Gewicht')}>
        {weights && (
          <ItemList empty={empty('Keine gelöschten Gewichtseinträge')}>
            {weights.slice(0, LIMIT).map((w) => (
              <ItemRow
                key={w.id}
                title={
                  <span className="tabular">
                    {fmtDate(w.date)} · {fmt2(w.kg)}&nbsp;kg
                  </span>
                }
                subtitle={<TrashLines updatedAt={w.updatedAt} today={today} />}
                trailing={restoreAction(`Gewicht vom ${fmtDate(w.date)} wiederherstellen`, () =>
                  restoreWeight(w),
                )}
              />
            ))}
          </ItemList>
        )}
      </Section>

      {/* Only for people who use the steps import: no empty section for everybody else. */}
      {allSteps && allSteps.length > 0 && (
        <Section title="Schritte" action={purgeSection('exerciseEntries', steps, 'Schritte')}>
          {steps && (
            <ItemList empty={empty('Keine gelöschten Schritte')}>
              {steps.slice(0, LIMIT).map((e) => (
                <ItemRow
                  key={e.id}
                  title={<span className="tabular">{fmtDate(e.date)}</span>}
                  subtitle={
                    <TrashLines
                      detail={`${fmt0(e.steps ?? 0)}\u00a0Schritte`}
                      updatedAt={e.updatedAt}
                      today={today}
                    />
                  }
                  trailing={restoreAction(`Schritte vom ${fmtDate(e.date)} wiederherstellen`, () =>
                    restoreSteps(e),
                  )}
                />
              ))}
            </ItemList>
          )}
        </Section>
      )}

      <Section title="Eigene Lebensmittel" action={purgeSection('customFoods', foods, 'Eigene Lebensmittel')}>
        {foods && (
          <ItemList empty={empty('Keine gelöschten Lebensmittel')}>
            {foods.slice(0, LIMIT).map((f) => (
              <ItemRow
                key={f.id}
                title={f.name}
                subtitle={
                  <TrashLines
                    detail={[`${fmt0(get(f.nutrients, N.kcal))}\u00a0kcal/100\u00a0${f.unit}`, f.brand]
                      .filter(Boolean)
                      .join(' · ')}
                    updatedAt={f.updatedAt}
                    today={today}
                  />
                }
                trailing={restoreAction(`${f.name} wiederherstellen`, () => restoreFood(f))}
              />
            ))}
          </ItemList>
        )}
      </Section>

      <Section title="Meals" action={purgeSection('meals', meals, 'Meals')}>
        {meals && (
          <ItemList empty={empty('Keine gelöschten Meals')}>
            {meals.slice(0, LIMIT).map((m) => (
              <ItemRow
                key={m.id}
                leading={<SavedPicture kind="meal" photoId={m.photoId} alt="" />}
                title={m.name}
                subtitle={
                  <TrashLines detail={fmtIngredients(m.items.length)} updatedAt={m.updatedAt} today={today} />
                }
                trailing={restoreAction(`${m.name} wiederherstellen`, () => restoreMeal(m))}
              />
            ))}
          </ItemList>
        )}
      </Section>

      <Section title="Eigene Sportarten" action={purgeSection('exerciseTypes', sports, 'Eigene Sportarten')}>
        {sports && (
          <ItemList empty={empty('Keine gelöschten Sportarten')}>
            {sports.slice(0, LIMIT).map((t) => (
              <ItemRow
                key={t.id}
                title={t.name}
                subtitle={
                  <TrashLines detail={`${fmt2(t.met)}\u00a0MET`} updatedAt={t.updatedAt} today={today} />
                }
                trailing={restoreAction(`${t.name} wiederherstellen`, () => restoreSport(t))}
              />
            ))}
          </ItemList>
        )}
      </Section>

      <Section title="Trainings" action={purgeSection('exerciseTemplates', trainings, 'Trainings')}>
        {trainings && (
          <ItemList empty={empty('Keine gelöschten Trainings')}>
            {trainings.slice(0, LIMIT).map((t) => (
              <ItemRow
                key={t.id}
                leading={<SavedPicture kind="training" photoId={t.photoId} alt="" />}
                title={t.name}
                subtitle={
                  <TrashLines
                    detail={trainingSummary(trainingItemsOf(t))}
                    updatedAt={t.updatedAt}
                    today={today}
                  />
                }
                trailing={restoreAction(`${t.name} wiederherstellen`, () => restoreTraining(t))}
              />
            ))}
          </ItemList>
        )}
      </Section>

      <Section title="Einkaufslisten" action={purgeSection('shoppingLists', lists, 'Einkaufslisten')}>
        {lists && listCounts && (
          <ItemList empty={empty('Keine gelöschten Einkaufslisten')}>
            {lists.slice(0, LIMIT).map((l) => (
              <ItemRow
                key={l.id}
                title={shoppingListName(l)}
                subtitle={
                  <TrashLines
                    detail={fmtShoppingCounts(listCounts.get(l.id))}
                    updatedAt={l.updatedAt}
                    today={today}
                  />
                }
                trailing={restoreAction(`${shoppingListName(l)} wiederherstellen`, () => restoreList(l))}
              />
            ))}
          </ItemList>
        )}
      </Section>

      <Section
        title="Fotos"
        action={
          // Two actions ("Fotos zeigen" and "Alle löschen"): one ⋯, while the section has photos.
          photos &&
          photos.length > 0 && (
            <HeadMenu
              label="Aktionen für Fotos"
              items={[
                revealItem(revealed),
                {
                  kind: 'destructive',
                  label: 'Alle löschen',
                  disabled: busy,
                  onSelect: () => askPurge(itemsOf('progressPhotos', photos)),
                },
              ]}
            />
          )
        }
      >
        {photos && (
          <ItemList empty={empty('Keine gelöschten Fotos')}>
            {photos.slice(0, LIMIT).map((p) => (
              <ItemRow
                key={p.id}
                leading={
                  <ProgressImage
                    photo={p}
                    size="thumb"
                    blurred={!revealed}
                    className="h-12 w-9 rounded-md"
                    alt=""
                  />
                }
                // The day as the title, the time beside the pose: "Do. 10.12. · 07:30" broke at the dot.
                title={<span className="tabular">{fmtWeekdayDot(p.date)}</span>}
                subtitle={
                  <TrashLines
                    detail={[p.takenAt.slice(11, 16), p.pose].filter(Boolean).join(' · ')}
                    updatedAt={p.updatedAt}
                    today={today}
                  />
                }
                trailing={restoreAction(`Foto vom ${fmtPhotoWhen(p)} wiederherstellen`, () =>
                  restorePhoto(p),
                )}
              />
            ))}
          </ItemList>
        )}
      </Section>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Endgültig löschen?"
        description={
          purging.length === 1
            ? '1 Eintrag wird aus dem Papierkorb entfernt und lässt sich nicht wiederherstellen.'
            : `${fmt0(purging.length)} Einträge werden aus dem Papierkorb entfernt und lassen sich nicht wiederherstellen.`
        }
        confirmLabel="Endgültig löschen"
        destructive
        onConfirm={purge}
      />
    </Page>
  );
}
