import {
  energyBreakdown,
  get,
  MICRO_NUTRIENTS,
  N,
  sumNutrients,
  type DayNote,
  type DaySummary,
  type ExerciseEntry,
  type FoodEntry,
  type ISODate,
} from '@ft/shared';
import { useState, type ReactNode } from 'react';
import { useDb } from '@/app/session';
import { CalorieRing } from '@/components/CalorieRing';
import { DetailBlock, DetailPanel } from '@/components/desktop/DetailPanel';
import { TextAreaField } from '@/components/Field';
import { Footnote } from '@/components/Footnote';
import { IconDone } from '@/components/icons';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { MacroBars } from '@/components/MacroBars';
import { MicroRow } from '@/components/NutrientBreakdown';
import { NutrientsDisclosure } from '@/components/NutrientsDisclosure';
import { Stat, StatGrid } from '@/components/StatGrid';
import { TextLink } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { trainingClipboard } from '@/db/clipboard';
import { reopenDays } from '@/db/notes';
import { BolusPanel } from '@/features/diary/bolus/BolusPanel';
import { useBolusAdvice } from '@/features/diary/bolus/useBolusAdvice';
import { ExerciseCard } from '@/features/diary/ExerciseCard';
import { CompletePastDays, NOTE_MAX_LENGTH, useNoteDraft } from '@/features/diary/NoteCard';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import { useClipboard, useDayNote, useToday } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt1, fmt2, fmtKcal, fmtPercent, fmtTime, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import type { PhoneTarget } from '../frame/shellContext';
import { WeightDialog } from '../shared/WeightDialog';
import type { WeighIn } from '../shared/weighIns';

type Open = (target: PhoneTarget) => void;

/** A block whose rows reach its edges, as in the phone's cards; only its head is inset. */
const FULL_BLEED = 'px-0 pb-0 [&>div:first-child]:pr-2 [&>div:first-child]:pl-4';

const entriesWord = (n: number) => `${fmt0(n)} ${n === 1 ? 'Eintrag' : 'Einträge'}`;

/**
 * The right column of the diary (2.4). It follows the selection: with chosen entries their sums and share of the day
 * stand at the top, else the day. Below it movement, weight, the note and "Tag abschließen"; a day ahead has neither
 * movement nor weight. Everything is written by the functions of the phone's page.
 */
export function DiarySide({
  date,
  meals,
  summary,
  exercises,
  selection,
  bolus,
  onBolusDone,
  action,
  onOpen,
  className,
}: {
  date: ISODate;
  meals: readonly DiaryDayMeal[];
  summary: DaySummary;
  exercises: ExerciseEntry[];
  selection: readonly FoodEntry[];
  /** The meal whose bolus advice shows. */
  bolus: DiaryDayMeal | null;
  /** The bolus was confirmed: it closes, as on the phone. */
  onBolusDone: () => void;
  /** Right in its head. */
  action?: ReactNode;
  /** Opens a page of the phone app beside the diary. */
  onOpen: Open;
  className?: string;
}) {
  const today = useToday();
  const future = date > today;
  const picked = selection.length > 0;
  const nutrients = picked ? sumNutrients(selection.map((e) => e.nutrients)) : summary.food;
  const kcal = get(nutrients, N.kcal);
  const dayKcal = get(summary.food, N.kcal);
  const grams = selection.reduce((s, e) => s + (e.grams ?? 0), 0);
  const energy = energyBreakdown(nutrients).macros;
  const share = (p: number) => fmtPercent(p / 100);
  const bolusMeal = bolus && meals.find((m) => m.id === bolus.id);
  return (
    <DetailPanel
      title={picked ? 'Auswahl' : 'Tag'}
      subtitle={
        picked
          ? [entriesWord(selection.length), grams > 0 && `${fmt0(grams)} g`].filter(Boolean).join(', ')
          : entriesWord(summary.entryCount)
      }
      actions={action}
      className={className}
    >
      {bolusMeal && <Bolus key={bolusMeal.id} meal={bolusMeal} onDone={onBolusDone} />}
      <DetailBlock>
        <div className="flex min-h-28 items-center gap-4" aria-live="polite">
          {picked ? (
            <StatGrid columns={2} className="flex-1">
              <Stat align="start" label="Auswahl" value={fmt0(kcal)} unit="kcal" />
              <Stat
                align="start"
                label="Anteil am Tag"
                value={dayKcal ? fmtPercent(kcal / dayKcal) : NO_VALUE}
                sub={`von ${fmtKcal(dayKcal)}`}
              />
            </StatGrid>
          ) : (
            <>
              <CalorieRing eaten={dayKcal} budget={summary.budgetKcal} over={summary.over} size={112} />
              <KeyValueList dense className="min-w-0 flex-1">
                <KeyValueRow label="Ziel" value={fmt0(summary.targets.kcal)} />
                <KeyValueRow
                  label="Bewegung"
                  value={`${summary.creditedKcal > 0 ? '+' : ''}${fmt0(summary.creditedKcal)}`}
                />
                <KeyValueRow label="Gegessen" value={fmt0(dayKcal)} />
              </KeyValueList>
            </>
          )}
        </div>
        <MacroBars
          className="mt-3"
          macros={[
            {
              key: 'protein',
              label: 'Protein',
              value: get(nutrients, N.protein),
              target: summary.targets.proteinG,
            },
            {
              key: 'carbs',
              label: 'Kohlenhydrate',
              value: get(nutrients, N.carbs),
              target: summary.targets.carbsG,
            },
            { key: 'fat', label: 'Fett', value: get(nutrients, N.fat), target: summary.targets.fatG },
          ]}
        />
        {energy.protein.share + energy.carbs.share + energy.fat.share > 0 && (
          <p className="tabular mt-2 text-xs text-muted-foreground">
            Energie: Protein {share(energy.protein.percent)}, KH {share(energy.carbs.percent)}, Fett{' '}
            {share(energy.fat.percent)}
          </p>
        )}
      </DetailBlock>
      <DetailBlock title="Weitere Nährstoffe">
        <ul className="grid gap-2">
          {MICRO_NUTRIENTS.map((code) => (
            <MicroRow key={code} code={code} value={nutrients[code]} target={summary.targets.micros[code]} />
          ))}
        </ul>
      </DetailBlock>
      <DetailBlock className="py-0 [&>div>*]:mb-0 [&>div>*]:border-t-0">
        <NutrientsDisclosure
          title={picked ? 'Auswahl' : 'Tag'}
          nutrients={nutrients}
          targets={summary.targets}
        />
      </DetailBlock>
      {!future && (
        <>
          <Movement date={date} exercises={exercises} onOpen={onOpen} />
          <Weight date={date} />
        </>
      )}
      <Note key={date} date={date} future={future} onOpen={onOpen} />
    </DetailPanel>
  );
}

/** The trainings and steps of the day: the rows, the menu and the suggestions of the phone's training card. */
function Movement({ date, exercises, onOpen }: { date: ISODate; exercises: ExerciseEntry[]; onOpen: Open }) {
  const clipboard = useClipboard();
  return (
    <ExerciseCard
      key={date}
      date={date}
      exercises={exercises}
      clipboard={trainingClipboard(clipboard)}
      onOpen={onOpen}
      frame={({ total, action, children }) => (
        <DetailBlock
          title="Bewegung"
          className={FULL_BLEED}
          meta={
            <span className="flex items-center gap-2">
              {total > 0 && <span>{fmt0(total)} kcal</span>}
              <span className="flex">{action}</span>
            </span>
          }
        >
          {children}
        </DetailBlock>
      )}
    />
  );
}

/** What was weighed on the day and where the trend stood; the dialog is the one of "Fortschritt". */
function Weight({ date }: { date: ISODate }) {
  const desk = useDesk();
  const [dialog, setDialog] = useState<{ date: ISODate; entry: 'new' | WeighIn } | null>(null);
  const weighed = desk.weights.find((w) => w.date === date);
  const trend = desk.trendOn(date);
  // Another day closes the dialog of the one before.
  const open = dialog?.date === date ? dialog.entry : null;
  return (
    <DetailBlock
      title="Gewicht"
      meta={
        <TextLink tone="quiet" onClick={() => setDialog({ date, entry: weighed ?? 'new' })}>
          {weighed ? 'Ändern' : 'Eintragen'}
        </TextLink>
      }
    >
      <KeyValueList dense>
        <KeyValueRow label="Gewogen" value={weighed ? `${fmt2(weighed.kg)}\u00a0kg` : NO_VALUE} />
        <KeyValueRow label="Trend" value={trend === null ? NO_VALUE : `${fmt1(trend)}\u00a0kg`} />
      </KeyValueList>
      <WeightDialog entry={open} date={date} onClose={() => setDialog(null)} />
    </DetailBlock>
  );
}

/** The note and "Tag abschließen", as the phone's note card writes them. Mounted anew for every day. */
function Note({ date, future, onOpen }: { date: ISODate; future: boolean; onOpen: Open }) {
  const note = useDayNote(date);
  if (note === undefined) return null;
  return <NoteForm date={date} note={note} future={future} onOpen={onOpen} />;
}

function NoteForm({
  date,
  note,
  future,
  onOpen,
}: {
  date: ISODate;
  note: DayNote | null;
  future: boolean;
  onOpen: Open;
}) {
  const db = useDb();
  const { run, busy } = useSubmitting();
  const { text, change } = useNoteDraft(date, note);
  const complete = () => onOpen({ to: '/day/$date/complete', params: { date } });
  return (
    <>
      <DetailBlock>
        <TextAreaField
          label="Notiz"
          placeholder="Wie lief der Tag? Hunger, Schlaf, Besonderheiten…"
          value={text}
          maxLength={NOTE_MAX_LENGTH}
          onChange={change}
        />
      </DetailBlock>
      {!future && (
        <DetailBlock className="[&>div]:gap-2">
          {note?.completedAt ? (
            <>
              <Footnote icon={<IconDone className="text-good-text" aria-hidden />}>
                Abgeschlossen um {fmtTime(note.completedAt)}
              </Footnote>
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <TextLink onClick={complete}>Prognose ansehen</TextLink>
                <TextLink tone="quiet" disabled={busy} onClick={() => void run(() => reopenDays(db, [date]))}>
                  Wieder öffnen
                </TextLink>
              </div>
            </>
          ) : (
            <Button variant="secondary" className="w-fit" onClick={complete}>
              <IconDone aria-hidden />
              Tag abschließen
            </Button>
          )}
          <CompletePastDays date={date} />
        </DetailBlock>
      )}
    </>
  );
}

/** The app's bolus panel, under the phone's conditions: the feature, and advice or a confirmed bolus. */
function Bolus({ meal, onDone }: { meal: DiaryDayMeal; onDone: () => void }) {
  const state = useBolusAdvice(meal);
  if (!state || (!state.advice && !state.frozen)) return null;
  return (
    <DetailBlock title={`Bolus, ${meal.name}`} className={FULL_BLEED}>
      <BolusPanel meal={meal} state={{ ...state, setOpen: (open) => !open && onDone() }} />
    </DetailBlock>
  );
}
