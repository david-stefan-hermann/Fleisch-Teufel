import { addDays, canBeNight, eatenAtOf } from '@ft/shared';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ChoiceList } from '@/components/ChoiceList';
import { TimeTrigger } from '@/components/DateField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { UserDb } from '@/db/dexie';
import { setDiaryMealTime, type DiaryDayMeal } from '@/db/diaryMeals';
import { useSettings } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtDayShort, fmtTime, fmtWeekdayShort } from '@/lib/format';

const hhmm = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

/** Sets the meal's time by hand, with an undo that brings back the old time and `timeEdited`. */
export async function saveMealTime(db: UserDb, meal: DiaryDayMeal, eatenAt: number): Promise<void> {
  const before = { eatenAt: meal.eatenAt, timeEdited: meal.timeEdited };
  await setDiaryMealTime(db, meal, eatenAt);
  notify.undo(
    `„${meal.name}“ auf ${fmtTime(eatenAt)} geändert`,
    () => void setDiaryMealTime(db, meal, before.eatenAt, before.timeEdited),
  );
}

/**
 * The moment an answer of the night question stands for, or null when the meal has it already (same
 * hour and minute on the same side of midnight): nothing to save, no toast.
 */
export function nightChoice(
  meal: Pick<DiaryDayMeal, 'date' | 'eatenAt' | 'night'>,
  at: { hour: number; minute: number },
  night: boolean,
): number | null {
  const now = new Date(meal.eatenAt);
  if (night === meal.night && at.hour === now.getHours() && at.minute === now.getMinutes()) return null;
  return eatenAtOf(meal.date, at.hour, at.minute, night);
}

/**
 * Which side of midnight a new time from the picker takes: a day time is the day; a time before the
 * day's start keeps the side the meal has while its current time lies before the day's start too
 * (the question was answered, or the meal was logged in the night); only a time that moves into that
 * range from outside asks. The side is where `eatenAt` lies: on the meal's day, or on the next
 * calendar day (`night`, `isNightOf`).
 */
export function nightAnswer(
  meal: Pick<DiaryDayMeal, 'eatenAt' | 'night'>,
  at: { hour: number; minute: number },
  dayStartHour?: number | null,
): 'day' | 'night' | 'ask' {
  if (!canBeNight(at.hour, dayStartHour)) return 'day';
  if (!canBeNight(new Date(meal.eatenAt).getHours(), dayStartHour)) return 'ask';
  return meal.night ? 'night' : 'day';
}

/** How long a saved time waits for the diary to show it before the old one shows again. */
const PENDING_MS = 2000;

/**
 * The time above a meal card: a tap opens the platform's time picker right away, and the time chosen
 * there is saved once the picker closes (one confirmation, a toast with "Rückgängig"). A time moved
 * into the range before the day's start asks afterwards whether it is the meal's day or the night
 * after it (`nightAnswer`: within that range the answer stays); so does a picker opened by a tap and
 * closed on such a time unchanged (the one way to switch day and night).
 */
export function MealTime({
  meal,
  label,
  className,
}: {
  meal: DiaryDayMeal;
  /** The accessible name of the field ("Mittagessen um 12:35, Uhrzeit ändern"). */
  label: string;
  className?: string;
}) {
  const db = useDb();
  const { run } = useSubmitting();
  // The night after a day reaches up to the start of the next one (the account's setting).
  const dayStartHour = useSettings()?.dayStartHour;
  // A time from the picker that waits for the night question.
  const [asking, setAsking] = useState<{ hour: number; minute: number } | null>(null);
  // A saved time the diary does not show yet (the write and the live query come later): shown
  // instead of the old one until the meal's `eatenAt` moves away from `from`, so the text never
  // jumps back to the old time in between.
  const [pending, setPending] = useState<{ at: number; from: number } | null>(null);
  if (pending && meal.eatenAt !== pending.from) setPending(null);
  const shownAt = pending && meal.eatenAt === pending.from ? pending.at : meal.eatenAt;
  const start = new Date(meal.eatenAt);

  function save(eatenAt: number) {
    const mark = { at: eatenAt, from: meal.eatenAt };
    setPending(mark);
    setAsking(null);
    const drop = () => setPending((p) => (p === mark ? null : p));
    void run(async () => {
      await saveMealTime(db, meal, eatenAt);
      return true;
    }).then((saved) => {
      // Failed or refused (a save still running): the old time again. Saved: the diary takes over;
      // should it never show the new time (undone at once), the old one comes back after a while.
      if (!saved) drop();
      else setTimeout(drop, PENDING_MS);
    });
  }

  function commit(value: string) {
    const [hour, minute] = value.split(':').map(Number);
    if (hour === undefined || minute === undefined || Number.isNaN(hour) || Number.isNaN(minute)) return;
    const answer = nightAnswer(meal, { hour, minute }, dayStartHour);
    if (answer === 'ask') setAsking({ hour, minute });
    else save(eatenAtOf(meal.date, hour, minute, answer === 'night'));
  }

  // The picker closed on the same time: a time that can be night still asks for day or night.
  function unchanged() {
    if (canBeNight(start.getHours(), dayStartHour)) {
      setAsking({ hour: start.getHours(), minute: start.getMinutes() });
    }
  }

  function choose(night: boolean) {
    const at = asking;
    if (!at) return;
    const eatenAt = nightChoice(meal, at, night);
    if (eatenAt === null) setAsking(null);
    else save(eatenAt);
  }

  const shown = new Date(shownAt);
  const time = asking ? hhmm(asking.hour, asking.minute) : hhmm(shown.getHours(), shown.getMinutes());
  return (
    <>
      <TimeTrigger
        label={label}
        value={time}
        onCommit={commit}
        onUnchanged={unchanged}
        className={className}
      />
      <Dialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{`${meal.name} um ${time}`}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <ChoiceList
              className="-mx-4"
              label="Tag"
              value={null}
              onChange={(v) => choose(v === 'night')}
              options={[
                { value: 'day', title: fmtDayShort(meal.date) },
                { value: 'night', title: `Nacht auf ${fmtWeekdayShort(addDays(meal.date, 1))}` },
              ]}
            />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsking(null)}>
              Abbrechen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
