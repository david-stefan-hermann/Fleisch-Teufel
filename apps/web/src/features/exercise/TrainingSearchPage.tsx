import {
  DEFAULT_WEIGHT_KG,
  metFor,
  normalize,
  pinnedFirst,
  trainingItemsOf,
  trainingKcal,
  trainingSummary,
  type ExerciseTemplate,
  type PinUsage,
} from '@ft/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DashedAddButton, TextLink } from '@/components/tappable';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { SavedPicture } from '@/components/SavedPicture';
import { useDb } from '@/app/session';
import { EmptyState, ListHeading, Page } from '@/components/Page';
import { SavedSection } from '@/components/SavedSection';
import { SearchScopeTabs } from '@/components/SearchScopeTabs';
import { pinKey, type PinIndex } from '@/db/pins';
import { startNewTraining } from '@/db/trainingDraft';
import {
  compareSuggestions,
  trainingHistory,
  trainingKey,
  type TrainingHistory,
  type TrainingValues,
} from '@/db/trainingSuggestions';
import { useDebounced } from '@/hooks/useDebounced';
import { useTrainingWeight } from '@/hooks/data';
import { usePinIndex, usePinSnapshot } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0 } from '@/lib/format';
import { trainingTarget } from '@/lib/into';
import {
  DEFAULT_SPORT_VALUES,
  describeValues,
  matchesTraining,
  useTrainings,
  useTypeOptions,
  type TypeOption,
} from './training';
import { CustomTypeDialog } from './TrainingFields';
import { UsageSubtitle } from '@/components/UsageSubtitle';
import { SearchField } from '@/components/SearchField';

type Tab = 'frequent' | 'recent' | 'mine';
const TABS: { id: Tab; label: string }[] = [
  { id: 'frequent', label: 'Häufig' },
  { id: 'recent', label: 'Kürzlich' },
  { id: 'mine', label: 'Eigene' },
];
const DEFAULT_TAB: Tab = 'frequent';

/** Remembers whether the "Trainings" section under "Eigene" is open (per device, default open). */
const TRAININGS_OPEN_KEY = 'ft:exercise:trainingsOpen';

/** A row of the search: a saved training or a sport. */
type Row =
  | { kind: 'training'; key: string; training: ExerciseTemplate; kcal: number; count: number }
  | { kind: 'sport'; key: string; type: TypeOption; values: TrainingValuesLike; kcal: number; count: number };
type TrainingValuesLike = Pick<TrainingValues, 'minutes' | 'intensity'>;

/**
 * The training search (`/exercise`, head "Eintragen", with `into` "Aktivität hinzufügen" like "Zutat
 * hinzufügen" of the food search): one search for sports and saved trainings, like the food
 * search (`/add`): tabs "Häufig · Kürzlich · Eigene" with the same mechanics (from two characters the
 * text searches everything and no tab is active; a tap on a tab filters the text there and shows an
 * x; a tap on the active tab searches everything again). "Häufig" ends with every sport A to Z. A tap
 * on a row opens the sport page or the log view ("Eintragen") of the saved training. With
 * `into=training:<id>` (the editor's "Aktivität hinzufügen"), `into=tlog:<id>:<visit>` (the same on "Training
 * eintragen") or `into=tgroup:<id>` (the same on the page of a logged package) only sports are listed.
 *
 * Pins as in the food search (plan D12, block 3): "Häufig" puts every pinned sport and saved training
 * first (`comparePinned`), "Eigene" only the own pinned ones, "Kürzlich" stays purely by time, typed text
 * puts pinned matches first. The order reads the pins as the list was shown (`usePinSnapshot`, taken
 * again when the tab, the filter or the text changes), the marks and the swipe the live ones.
 */
export function TrainingSearchPage() {
  const search = useSearch({ from: '/authed/exercise' });
  const navigate = useNavigate({ from: '/exercise' });
  const db = useDb();
  const { date } = search;
  const into = trainingTarget(search.into);
  const sportsOnly = into !== null;
  const tab = TABS.find((t) => t.id === search.tab)?.id ?? DEFAULT_TAB;
  const [query, setQuery] = useState(search.q ?? '');
  const q = useDebounced(query.trim(), 150);
  useEffect(() => {
    if ((search.q ?? '') === q) return;
    void navigate({
      search: (s) => ({ ...s, q: q || undefined, ...(q.length < 2 && { scope: undefined }) }),
      replace: true,
      resetScroll: false,
    });
  }, [q, search.q, navigate]);
  const typing = q.length >= 2;
  const filter: Tab | null = !typing
    ? null
    : search.scope === 'all'
      ? null
      : (search.scope ?? (tab === 'mine' ? 'mine' : null));

  const options = useTypeOptions();
  const trainings = useTrainings();
  const weight = useTrainingWeight(date)?.kg ?? DEFAULT_WEIGHT_KG;
  const history = useLiveQuery(
    () => trainingHistory(db, date, { withLogged: true, limit: Number.POSITIVE_INFINITY }),
    [db, date],
  );
  const [customName, setCustomName] = useState<string | null>(null);
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex, { weightKg: weight });
  const atShow = usePinSnapshot(pinIndex, `${tab}|${filter ?? ''}|${q}`);

  const rows = useMemo(
    () =>
      history && trainings && atShow
        ? trainingSearchRows(options, trainings, history, weight, sportsOnly, atShow)
        : null,
    [options, trainings, history, weight, sportsOnly, atShow],
  );

  const pickTab = (t: Tab) => {
    const tabParam = t === DEFAULT_TAB ? undefined : t;
    const scope = query.trim().length < 2 ? undefined : t === filter ? ('all' as const) : t;
    void navigate({
      search: (s) => ({ ...s, scope, ...(scope !== 'all' && { tab: tabParam }) }),
      replace: true,
      resetScroll: false,
    });
  };

  const searchEverywhere = () =>
    void navigate({ search: (s) => ({ ...s, scope: 'all' as const }), replace: true, resetScroll: false });
  /** Typed text without a hit under "Häufig" or "Kürzlich", as in the food search. */
  const nothingIn = (t: Tab) => (
    <EmptyState compact title={`Nichts in „${TABS.find((x) => x.id === t)?.label}“ für „${q}“`}>
      <TextLink onClick={searchEverywhere}>Überall suchen</TextLink>
    </EmptyState>
  );

  const { busy, run } = useSubmitting();
  const newTraining = () =>
    run(async () => {
      const templateId = await startNewTraining(db);
      await navigate({ to: '/trainings/$templateId', params: { templateId } });
    });

  const linkSearch = { date, ...(search.into ? { into: search.into } : {}) };
  const list = (rowsOf: Row[], caption?: string, add?: ReactNode, empty?: string, label = caption) => (
    <RowList
      caption={caption}
      label={label}
      rows={rowsOf}
      search={linkSearch}
      swipe={swipe}
      options={options}
      add={add}
      empty={empty}
    />
  );
  const matches = (r: Row) =>
    r.kind === 'training'
      ? matchesTraining(q, [r.training.name, ...trainingItemsOf(r.training).map((i) => i.typeName)])
      : normalize(r.type.name).includes(normalize(q));
  const shown = (list: Row[]) => (typing ? list.filter(matches) : list);

  const custom = rows?.own ?? [];
  const createRow = typing && (
    <DashedAddButton className="mb-4" onClick={() => setCustomName(q)}>
      <span className="truncate">Eigene Sportart „{q}“ anlegen</span>
    </DashedAddButton>
  );

  let body: ReactNode = null;
  if (rows) {
    if (typing && filter === null) {
      const found = rows.pinnedFirst(rows.all.filter(matches).sort(byUse));
      body = (
        <>
          {found.length > 0 ? list(found) : <EmptyState compact title={`Nichts gefunden für „${q}“`} />}
          {createRow}
        </>
      );
    } else if ((filter ?? tab) === 'frequent') {
      const frequent = shown(rows.frequent);
      const rest = shown(rows.az.filter((r) => !rows.frequent.some((f) => f.key === r.key)));
      body = (
        <>
          {frequent.length > 0 && list(frequent)}
          {rest.length > 0 && list(rest, 'Alle Sportarten')}
          {typing && frequent.length + rest.length === 0 && nothingIn('frequent')}
        </>
      );
    } else if ((filter ?? tab) === 'recent') {
      const recent = shown(rows.recent);
      body =
        recent.length > 0 ? (
          list(recent)
        ) : typing ? (
          nothingIn('recent')
        ) : (
          <EmptyState compact title="Noch keine Einträge" />
        );
    } else {
      const saved = into ? [] : shown(rows.saved);
      const own = shown(custom);
      // Typed text shows only the sections with a hit; the "anlegen" areas belong to the whole list.
      body = typing ? (
        <>
          {saved.length > 0 && list(saved, `Trainings (${saved.length})`, undefined, undefined, 'Trainings')}
          {own.length > 0 && list(own, 'Eigene Sportarten')}
          {saved.length + own.length === 0 && (
            <EmptyState compact title="Nichts Eigenes gefunden">
              <TextLink onClick={() => setCustomName(q)}>Eigene Sportart anlegen</TextLink>
            </EmptyState>
          )}
        </>
      ) : (
        <>
          {!into && (
            <SavedSection
              title="Trainings"
              count={saved.length}
              storageKey={TRAININGS_OPEN_KEY}
              add={
                <DashedAddButton busy={busy} onClick={() => void newTraining()}>
                  Neues Training
                </DashedAddButton>
              }
            >
              <RowList
                label="Trainings"
                rows={saved}
                search={linkSearch}
                swipe={swipe}
                options={options}
                empty="Noch keine Trainings"
              />
            </SavedSection>
          )}
          {list(
            own,
            'Eigene Sportarten',
            <DashedAddButton onClick={() => setCustomName('')}>Eigene Sportart anlegen</DashedAddButton>,
            'Noch keine eigenen Sportarten',
          )}
        </>
      );
    }
  }

  return (
    <Page
      title={into ? 'Aktivität hinzufügen' : 'Eintragen'}
      back
      withTabBar={false}
      headerExtra={
        <div className="grid gap-3">
          <SearchField
            label={into ? 'Sportart suchen' : 'Sportart oder Training suchen'}
            placeholder={into ? 'Sportart suchen…' : 'Sportart oder Training suchen…'}
            value={query}
            onChange={setQuery}
          />
          <SearchScopeTabs
            tabs={TABS}
            value={filter ?? (typing ? '' : tab)}
            filter={filter}
            onPick={pickTab}
            controls="training-search-results"
          />
        </div>
      }
    >
      <div id="training-search-results" data-flush-host="" role="tabpanel" aria-label="Ergebnisse">
        {body}
        <CustomTypeDialog
          key={customName ?? ''}
          open={customName !== null}
          defaultName={customName ?? ''}
          onOpenChange={(o) => !o && setCustomName(null)}
          onCreated={(typeKey) =>
            void navigate({ to: '/sport/$typeKey', params: { typeKey }, search: linkSearch })
          }
        />
      </div>
    </Page>
  );
}

/** Most used first, then by name (a typed search). */
const byUse = (a: Row, b: Row) => b.count - a.count || rowName(a).localeCompare(rowName(b), 'de');
const rowName = (r: Row) => (r.kind === 'training' ? r.training.name : r.type.name);

/**
 * The lists of the search from the history and the pins as the list was shown (`pins`, plan D12):
 *
 * - `frequent` ("Häufig"): every pinned saved training and pinned sport first (also never logged ones),
 *   among them by `comparePinned` (uses within `SUGGESTION_DAYS`, then the last logging, then the name);
 *   then the suggestions by score without them. The history ranks its suggestions by the live pins, so
 *   they are ranked here again without them: a row pinned while the list shows keeps its place (D5).
 * - `recent` ("Kürzlich"): by the last logging only, no pinned block.
 * - `az`: all sports A to Z ("Alle Sportarten" under "Häufig", without the rows already above).
 * - `saved`, `own` ("Eigene"): saved trainings and own sports, the pinned ones first, then by name.
 * - `all` and `pinnedFirst` for typed text: the caller sorts the matches by use, then puts the pinned first.
 *
 * With `sportsOnly` (adding an activity to a saved training or a package) saved trainings are left out.
 */
export function trainingSearchRows(
  options: readonly TypeOption[],
  trainings: readonly ExerciseTemplate[],
  history: TrainingHistory,
  weightKg: number,
  sportsOnly: boolean,
  pins: Pick<PinIndex, 'keys'>,
) {
  const count = (key: string) => history.stats.get(key)?.count ?? 0;
  const sportRow = (type: TypeOption): Row => {
    const last = history.last.get(type.key);
    const values = last ?? DEFAULT_SPORT_VALUES;
    const intensity = type.custom ? 'moderate' : values.intensity;
    return {
      kind: 'sport',
      key: type.key,
      type,
      values: { minutes: values.minutes, intensity },
      kcal: trainingKcal(metFor(type, intensity), weightKg, values.minutes),
      count: count(type.key),
    };
  };
  const trainingRow = (t: ExerciseTemplate): Row => ({
    kind: 'training',
    key: trainingKey(t.id, t.typeKey),
    training: t,
    kcal: trainingItemsOf(t).reduce((sum, i) => {
      const type = options.find((o) => o.key === i.typeKey);
      return type ? sum + trainingKcal(metFor(type, i.intensity), weightKg, i.minutes) : sum;
    }, 0),
    count: count(trainingKey(t.id, t.typeKey)),
  });
  /** How a row pinned when the list was shown was used; null when it was not pinned then. */
  const usage = (r: Row): PinUsage | null => {
    const pinned = pins.keys.has(
      r.kind === 'training'
        ? pinKey({ kind: 'training', ref: r.training.id })
        : pinKey({ kind: 'sport', ref: r.type.key }),
    );
    if (!pinned) return null;
    const last = history.stats.get(r.key)?.lastDate;
    return { name: rowName(r), uses: r.count, lastAt: last ? Date.parse(last) : null };
  };
  const byName = (a: Row, b: Row) => rowName(a).localeCompare(rowName(b), 'de', { sensitivity: 'base' });
  const sports = new Map(options.map((o) => [o.key, sportRow(o)]));
  const saved = sportsOnly ? [] : trainings.map(trainingRow).sort(byName);
  const byKey = new Map<string, Row>([...sports, ...saved.map((r) => [r.key, r] as const)]);
  const az = [...sports.values()].sort(byName);
  const all = [...saved, ...az];
  const pinned = pinnedFirst(all, usage).filter((r) => usage(r) !== null);
  const pinnedKeys = new Set(pinned.map((r) => r.key));
  const suggested = history.suggestions
    // Logged in the window (a pinned saved training never logged joins only as a pin) and not pinned then.
    .filter((s) => s.lastDate !== null && !pinnedKeys.has(s.key))
    .sort((a, b) => compareSuggestions({ ...a, pinned: false }, { ...b, pinned: false }))
    .flatMap((s) => byKey.get(s.key) ?? []);
  const frequent = [...pinned, ...suggested];
  const recent = [...history.stats]
    .sort(([, a], [, b]) => b.lastDate.localeCompare(a.lastDate))
    .flatMap(([key]) => byKey.get(key) ?? []);
  return {
    frequent,
    recent,
    az,
    saved: pinnedFirst(saved, usage),
    own: pinnedFirst(
      az.filter((r) => r.kind === 'sport' && r.type.custom),
      usage,
    ),
    all,
    pinnedFirst: (list: Row[]) => pinnedFirst(list, usage),
  };
}

/** The row makers of `useRowSwipe` (one per page). */
type Swipe = ReturnType<typeof useRowSwipe>;

function RowList({
  caption,
  label = caption,
  rows,
  search,
  swipe,
  options,
  add,
  empty,
}: {
  caption?: string;
  /** The accessible name of the list. */
  label?: string;
  rows: Row[];
  search: { date: string; into?: string };
  swipe: Swipe;
  /** The sports, so a saved training copies with the MET of each activity. */
  options: readonly TypeOption[];
  /** The dashed "anlegen" area under the caption, above the rows (like "Eigenes Lebensmittel anlegen"). */
  add?: ReactNode;
  /** The grey line while there are no rows. */
  empty?: string;
}) {
  return (
    <>
      {caption && <ListHeading>{caption}</ListHeading>}
      {add && <div className={rows.length > 0 || empty ? 'mb-2' : 'mb-4'}>{add}</div>}
      <ItemList onPage label={label} empty={empty} className="mb-4">
        {rows.map((r) => (
          <SearchRow key={r.key} row={r} search={search} swipe={swipe} options={options} />
        ))}
      </ItemList>
    </>
  );
}

/**
 * A row of the training search, the twin of the food search's rows (`AddFoodPage`): the title wraps,
 * "N× eingetragen" opens the subline (`UsageSubtitle`, the same place as there), the kcal at the
 * right. A saved training is told from a sport by its picture in front (`SavedPicture`), as a saved
 * meal by its photo. Like every food search row it swipes (`useRowSwipe`): a sport copies with the row's
 * duration and intensity and pins the sport, a saved training copies all its activities and pins the
 * training; a pinned one carries `PinMark` after the title.
 */
function SearchRow({
  row,
  search,
  swipe,
  options,
}: {
  row: Row;
  search: { date: string; into?: string };
  swipe: Swipe;
  options: readonly TypeOption[];
}) {
  const value = { value: fmt0(row.kcal), unit: 'kcal' };
  // The parts break only between each other, so a duration never gets cut by the badge.
  const subline = (text: string) => <UsageSubtitle count={row.count} parts={text.split(' · ')} />;
  if (row.kind === 'training') {
    const t = row.training;
    return (
      <ItemRow
        to={{ to: '/trainings/$templateId', params: { templateId: t.id }, search: { date: search.date } }}
        leading={<SavedPicture kind="training" photoId={t.photoId} alt="Training" />}
        title={t.name}
        subtitle={subline(trainingSummary(trainingItemsOf(t)))}
        value={value}
        onPage
        {...swipe.training(t, options)}
      />
    );
  }
  return (
    <ItemRow
      to={{ to: '/sport/$typeKey', params: { typeKey: row.type.key }, search }}
      title={row.type.name}
      subtitle={subline(describeValues(row.values))}
      value={value}
      onPage
      {...swipe.sport(row.type, row.values)}
    />
  );
}
