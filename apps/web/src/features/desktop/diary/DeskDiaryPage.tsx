import { DEFAULT_MEAL_NAMES, type FoodEntry, type ISODate } from '@ft/shared';
import { useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { DayNav } from '@/components/desktop/DayNav';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { Movable } from '@/components/desktop/Movable';
import { PanelStack } from '@/components/desktop/PanelStack';
import { usePeriod } from '@/components/desktop/period';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { IconAdd, IconFood, IconSelect, IconShare } from '@/components/icons';
import { Section } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { foodClipboard, isCopying, readClipboardSettled } from '@/db/clipboard';
import { isPlanDish } from '@/db/plan';
import { clipboardGroup } from '@/features/diary/DiaryHeadMenu';
import { DiaryOffers, NoGoalsNotice } from '@/features/diary/DiaryNotices';
import { focusElement, type DiaryFocus } from '@/features/diary/diaryScroll';
import { ShareDayDialog } from '@/features/diary/share/ShareDayDialog';
import {
  useClipboard,
  useDayExercises,
  useDayMeals,
  useDayNote,
  useDaySuggestions,
  useDaySummary,
  useMealChoice,
  useSettings,
  useToday,
} from '@/hooks/data';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useDiaryPlan } from '@/hooks/plan';
import { useSubmitting } from '@/hooks/useSubmitting';
import { calendarYears } from '@/lib/calendar';
import { fmtDayLong } from '@/lib/format';
import { clearLogStart } from '@/lib/logFlow';
import { cn } from '@/lib/utils';
import { DeskGate } from '../data/deskData';
import { useShell, type PhoneTarget } from '../frame/shellContext';
import { logDay } from '../plan/actions';
import {
  attempt,
  copyRows,
  deleteRows,
  nameOfRows,
  pasteInto,
  pasteNew,
  rowCount,
  saveAsMeal,
} from './actions';
import { DiaryCalendar } from './DiaryCalendar';
import { DiarySide } from './DiarySide';
import { DiaryTable } from './DiaryTable';
import { shownEntry } from './entryTarget';
import type { ChangeRows, RemoveRows } from './rowWrites';
import { useDiaryKeys } from './useDiaryKeys';
import { usePanelPhone } from './usePanelPhone';

/** From this window width on the day has a column of its own. */
const WIDE = '(min-width: 1280px)';
const NONE: ReadonlySet<string> = new Set();

/** The diary on a computer: calendar and week, the day's entries as a table, the day itself with the phone's pages over it. */
export function DeskDiaryPage() {
  return (
    <DeskGate>
      <Day />
    </DeskGate>
  );
}

function Day() {
  const db = useDb();
  const shell = useShell();
  const today = useToday();
  const date = useSearch({ from: '/authed/' }).date ?? today;
  const wide = useMediaQuery(WIDE);
  const { first } = usePeriod();
  const meals = useDayMeals(date);
  const summary = useDaySummary(date);
  const exercises = useDayExercises(date);
  const next = useMealChoice(date, 0, 'new')?.next;
  const suggestions = useDaySuggestions(date);
  const plan = useDiaryPlan(date);
  const settings = useSettings();
  const note = useDayNote(date);
  const clipboard = useClipboard() ?? null;
  const food = foodClipboard(clipboard);
  const { run } = useSubmitting();
  // Its own guard: a paste right after a copy waits for it instead of being dropped.
  const { run: runPaste } = useSubmitting();
  const [sharing, setSharing] = useState(false);
  /** Where the day itself stands: in the right column, else under the calendar. */
  const [sideHost, setSideHost] = useState<HTMLElement | null>(null);
  const [bolus, setBolus] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ date: ISODate; ids: ReadonlySet<string> }>({ date, ids: NONE });
  // The diary is reached: a logging flow remembered earlier must not trigger anything later.
  useEffect(clearLogStart, []);

  /** What was logged, until its row is there. */
  const logged = useRef<DiaryFocus | null>(null);
  const reveal = useCallback(() => {
    const f = logged.current;
    // The meal alone only where no row is named: else the row is on its way.
    const el = f && focusElement(f.rows.length > 0 ? { ...f, mealId: undefined } : f);
    if (!el) return;
    logged.current = null;
    el.scrollIntoView({ block: 'nearest' });
  }, []);
  useEffect(reveal, [reveal, meals, date]);
  const day = useMemo(() => meals?.flatMap((m) => m.entries) ?? [], [meals]);
  const { setHost, ...phone } = usePanelPhone({
    date,
    entries: day,
    wide,
    onClosed: (focus) => {
      const row = phone.shown;
      if (focus) {
        logged.current = focus;
        if (focus.date !== date) phone.toDay(focus.date);
        else reveal();
      } else if (row)
        requestAnimationFrame(() => {
          // The keyboard goes on where it was.
          if (document.activeElement === document.body)
            document
              .querySelector<HTMLElement>(`tr[data-pick][data-row~="${CSS.escape(row)}"]`)
              ?.focus({ preventScroll: true });
        });
    },
  });

  const ids = picked.date === date ? picked.ids : NONE;
  const selection = useMemo(() => day.filter((e) => ids.has(e.id)), [day, ids]);
  /** What the menu and the keys act on: the marked entries, else the one that is open. */
  const { shown } = phone;
  const acting = useMemo(() => {
    if (selection.length > 0 || shown === null) return selection;
    return day.filter((e) => e.id === shown || e.groupId === shown);
  }, [selection, day, shown]);
  const actingName = useLiveQuery(
    async () => (acting.length > 0 ? nameOfRows(db, acting, day) : ''),
    [db, acting, day],
  );

  // One pair of functions for all rows: a row is only drawn anew when it shows something else.
  const latest = useRef({ date, shown, close: phone.close, openPhone: shell.openPhone });
  useEffect(() => {
    latest.current = { date, shown, close: phone.close, openPhone: shell.openPhone };
  });
  const select = useCallback((next: ReadonlySet<string>) => {
    const now = latest.current;
    setPicked({ date: now.date, ids: next });
    // The right column says what is chosen then, no longer the open entry; "Eintragen" stays.
    if (next.size > 0 && now.shown) void now.close();
  }, []);
  const open = useCallback((target: PhoneTarget) => {
    const { shown: now, openPhone } = latest.current;
    const next = shownEntry(`${target.to}?entryId=${String(target.search?.entryId ?? '')}`);
    const id = target.params?.entryId ?? target.params?.groupId ?? next;
    // The row that is open already keeps what was typed beside it.
    if (!id || id !== now) openPhone(target);
  }, []);
  const showBolus = useCallback((mealId: string | null) => {
    setBolus(mealId);
    if (mealId) void latest.current.close();
  }, []);

  const copy = (list: readonly FoodEntry[]) => run(() => copyRows(db, list, day));
  const change: ChangeRows = async (list, write) => {
    const written = await phone.settle(list);
    if (!written) return false;
    const done = await attempt(write);
    written();
    return done;
  };
  /** The one way to delete: of the menu, the keys, a swipe and the head of a meal. */
  const remove: RemoveRows = async (list, name) => {
    const going = new Set(list.map((e) => e.id));
    const open = day.filter((e) => shown !== null && (e.id === shown || e.groupId === shown));
    const gone = await run(async () => {
      // What is open and goes closes first; a group that only loses an ingredient stays.
      if (open.length > 0 && open.every((e) => going.has(e.id)) && !(await phone.close())) return false;
      return change(list, () => deleteRows(db, list, day, name));
    });
    if (gone) setPicked({ date, ids: NONE });
    return gone === true;
  };
  const writes = useRef({ change, remove });
  useEffect(() => {
    writes.current = { change, remove };
  });
  const changeStored = useCallback<ChangeRows>((list, write) => writes.current.change(list, write), []);
  const removeStored = useCallback<RemoveRows>((list, name) => writes.current.remove(list, name), []);
  const paste = (mealId: string | null) =>
    runPaste(async () => {
      // Read now: right after Ctrl C the page still shows what was copied before.
      const food = foodClipboard(await readClipboardSettled(db));
      if (!food || !next) return;
      const meal = meals?.find((m) => m.id === mealId);
      await (meal ? pasteInto(db, food, meal) : pasteNew(db, food, date, next));
    });
  const all = () => select(new Set(day.map((e) => e.id)));
  useDiaryKeys({
    copy: (row) => {
      const list = row && selection.length === 0 ? day.filter((e) => row.includes(e.id)) : acting;
      if (list.length > 0) void copy(list);
      return list.length > 0;
    },
    paste: (mealId) => {
      if (!food && !isCopying()) return false;
      void paste(mealId);
      return true;
    },
    remove: () => {
      if (acting.length > 0) void remove(acting);
      return acting.length > 0;
    },
    all: () => {
      if (day.length > 0) all();
      return day.length > 0;
    },
  });

  const loaded = summary && exercises && settings && meals && next;
  // A coming day is not eaten yet.
  const loggable = date <= today && plan?.date === date && plan.planned.some(isPlanDish);
  const side = loaded && (
    <DiarySide
      date={date}
      meals={meals}
      summary={summary}
      exercises={exercises}
      selection={selection}
      bolus={meals.find((m) => m.id === bolus) ?? null}
      onBolusDone={() => setBolus(null)}
      action={
        <Button size="icon" aria-label="Essen eintragen" onClick={() => shell.openLog()}>
          <IconAdd aria-hidden />
        </Button>
      }
      onOpen={open}
      className={wide ? 'h-full w-full max-xl:w-full' : 'w-full max-xl:w-full'}
    />
  );
  const title = fmtDayLong(date);
  // It changes its place with the width; its elements are moved, so a dialog that is open on it stays (`Movable`).
  const sidePlace = <div ref={setSideHost} className={wide ? 'h-full' : undefined} />;
  return (
    <DesktopPage
      title="Tagebuch"
      controls={
        <DayNav
          day={date}
          min={first < date ? first : date}
          max={`${calendarYears(today, null, date).at(-1)}-12-31`}
          today={today}
          onChange={phone.toDay}
          onStep={phone.step}
        />
      }
      panelStays
      panel={
        wide && (
          <PanelStack place={setHost} covered={phone.covered}>
            {sidePlace}
          </PanelStack>
        )
      }
    >
      <div className="flex items-start gap-(--page-gap)">
        <div className={cn('grid shrink-0 gap-(--page-gap)', wide ? 'w-70' : 'w-84')}>
          <DiaryCalendar day={date} onPick={phone.toDay} tall={wide} />
          {!wide && sidePlace}
        </div>
        <div className="sticky top-[calc(var(--topbar-h)+var(--page-gap))] flex min-h-(--page-fill) min-w-0 flex-1 flex-col">
          <NoGoalsNotice />
          {loaded && <DiaryOffers date={date} today={today} />}
          <Section
            aria-label="Einträge"
            title={title}
            action={
              <SelectionMenu
                count={selection.length > 0 ? rowCount(selection, day) : 0}
                single={acting.length > 0}
                onClear={() => select(NONE)}
                items={[
                  { kind: 'copy', label: 'Auswahl kopieren', onSelect: () => copy(acting) },
                  {
                    kind: 'save',
                    save: {
                      thing: 'Meal',
                      defaultName: actingName ?? '',
                      onSaveNew: (name) => saveAsMeal(db, name, acting),
                    },
                  },
                  { kind: 'destructive', label: 'Ausgewählte löschen', onSelect: () => remove(acting) },
                ]}
                tile={{
                  label: `Aktionen für ${title}`,
                  group: clipboard && clipboardGroup(db, clipboard),
                  items: [
                    food && {
                      kind: 'paste',
                      label: `„${food.name}“ einfügen`,
                      onSelect: () => paste(null),
                    },
                    {
                      kind: 'copy',
                      label: 'Tag kopieren',
                      disabled: day.length === 0,
                      onSelect: () => copyRows(db, day, day, title),
                    },
                    {
                      kind: 'view',
                      icon: IconSelect,
                      label: 'Alle auswählen',
                      disabled: day.length === 0,
                      onSelect: all,
                    },
                    loggable && {
                      kind: 'view',
                      icon: IconFood,
                      label: 'Geplantes eintragen',
                      onSelect: () =>
                        void run(() =>
                          logDay({ db, today, standard: settings?.mealNames ?? DEFAULT_MEAL_NAMES }, date),
                        ),
                    },
                    {
                      kind: 'view',
                      icon: IconShare,
                      label: 'Tag teilen',
                      disabled: !loaded || note === undefined,
                      onSelect: () => setSharing(true),
                    },
                  ],
                }}
              />
            }
            className="mb-0 flex min-h-96 min-w-0 grow basis-0 flex-col"
          >
            {loaded && (
              <DiaryTable
                key={date}
                date={date}
                meals={meals}
                summary={summary}
                next={next}
                clipboard={food}
                suggestions={suggestions}
                plan={plan}
                standard={settings.mealNames}
                selected={ids}
                onSelect={select}
                shown={shown}
                onOpen={open}
                onChange={changeStored}
                onRemove={removeStored}
                bolusFor={bolus}
                onBolus={showBolus}
              />
            )}
          </Section>
        </div>
      </div>
      <Movable host={sideHost} frame={() => null}>
        {side}
      </Movable>
      {loaded && note !== undefined && (
        <ShareDayDialog
          key={`share:${date}`}
          open={sharing}
          onOpenChange={setSharing}
          date={date}
          summary={summary}
          exerciseCredited={settings.addExerciseCalories}
          meals={meals}
          exercises={exercises}
          note={note?.note ?? ''}
        />
      )}
    </DesktopPage>
  );
}
