import { addDays, get, isStepsEntry, N, sortPhotos, type DaySummary, type ISODate } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { CalorieRing } from '@/components/CalorieRing';
import { DetailBlock, DetailPanel } from '@/components/desktop/DetailPanel';
import { IconBack, IconDiary, IconForward } from '@/components/icons';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { MacroBars } from '@/components/MacroBars';
import { RowTitle } from '@/components/RowTitle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ProgressImage } from '@/features/progress/photos/ProgressImage';
import { fmt0, fmt1, fmt2, fmtDayLong, fmtKcal, fmtTime, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { entryName } from './entryName';

/** The three macros of a day for `MacroBars`. */
const macrosOfDay = (d: DaySummary) => {
  return [
    { key: 'protein' as const, label: 'Protein', value: get(d.food, N.protein), target: d.targets.proteinG },
    { key: 'carbs' as const, label: 'Kohlenhydrate', value: get(d.food, N.carbs), target: d.targets.carbsG },
    { key: 'fat' as const, label: 'Fett', value: get(d.food, N.fat), target: d.targets.fatG },
  ];
};

/**
 * The window of a day: kcal against budget, macros, meals, movement, weight, photos, note. The same wherever a day is
 * clicked; the arrows go to the day before and after, "Im Tagebuch öffnen" leads to editing. Only below a `DeskGate`.
 */
export function DayPanel({ date, onClose }: { date: ISODate; onClose: () => void }) {
  const desk = useDesk();
  const db = useDb();
  const navigate = useNavigate();
  const [step, setStep] = useState({ from: date, day: date });
  const day = step.from === date ? step.day : date;
  const d = desk.dayOf(day);
  const row = desk.rowByDate.get(day);
  const meals = desk.mealsOf(day);
  const trainings = desk.exercisesOf(day).filter((x) => !isStepsEntry(x));
  const note = desk.noteOf(day);
  const trend = desk.trendOn(day);
  const shots = useLiveQuery(
    async () => sortPhotos(await db.progressPhotos.where('date').equals(day).toArray()),
    [db, day],
  );
  const kcal = get(d.food, N.kcal);
  const partial = row?.logged && day !== desk.today && !desk.isComplete(row);
  return (
    <DetailPanel
      className="sm:max-w-3xl"
      title={fmtDayLong(day)}
      subtitle={day === desk.today ? 'Heute' : undefined}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Tag davor"
            disabled={day <= desk.firstDay}
            onClick={() => setStep({ from: date, day: addDays(day, -1) })}
          >
            <IconBack className="size-5" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Tag danach"
            disabled={day >= desk.today}
            onClick={() => setStep({ from: date, day: addDays(day, 1) })}
          >
            <IconForward className="size-5" aria-hidden />
          </Button>
        </>
      }
      footer={
        <Button onClick={() => void navigate({ to: '/', search: { date: day } })}>
          <IconDiary aria-hidden />
          Im Tagebuch öffnen
        </Button>
      }
    >
      <div className="grid grid-cols-1 content-start gap-x-2 sm:grid-cols-2">
        <div>
          <DetailBlock title="Kalorien" meta={partial && <Badge variant="muted">unvollständig</Badge>}>
            <div className="flex items-center gap-4">
              <CalorieRing eaten={kcal} budget={d.budgetKcal} over={d.over} size={112} />
              <KeyValueList dense className="min-w-0 flex-1">
                <KeyValueRow label="Ziel" value={fmtKcal(d.targets.kcal)} />
                <KeyValueRow label="Bewegung" value={`+${fmtKcal(d.creditedKcal)}`} />
                <KeyValueRow label="Gegessen" value={d.entryCount ? fmtKcal(kcal) : NO_VALUE} />
              </KeyValueList>
            </div>
            <MacroBars macros={macrosOfDay(d)} className="mt-3" />
          </DetailBlock>
          <DetailBlock title="Bewegung">
            <KeyValueList dense>
              {trainings.map((t) => (
                <KeyValueRow key={t.id} label={t.name} value={`${fmt0(t.minutes)}\u00a0Min.`} />
              ))}
              <KeyValueRow label="Schritte" value={row?.steps == null ? NO_VALUE : fmt0(row.steps)} />
            </KeyValueList>
          </DetailBlock>
        </div>
        <div>
          <DetailBlock title="Mahlzeiten">
            {meals.length === 0 && <p className="text-sm text-muted-foreground">Nichts eingetragen</p>}
            <ul role="list" className="grid grid-cols-1">
              {meals.map((m) => (
                <li key={m.id} className="py-1 text-sm">
                  <div className="flex items-baseline gap-2">
                    <span className="tabular w-10 shrink-0 text-xs text-muted-foreground">
                      {fmtTime(m.eatenAt)}
                    </span>
                    <RowTitle text={m.name} className="flex-1 font-medium" />
                    <span className="tabular shrink-0">
                      {fmtKcal(m.entries.reduce((s, e) => s + get(e.nutrients, N.kcal), 0))}
                    </span>
                  </div>
                  <p className="truncate pl-12 text-xs text-muted-foreground">
                    {[...new Set(m.entries.map((e) => entryName(desk, e)))].join(', ')}
                  </p>
                </li>
              ))}
            </ul>
          </DetailBlock>
          <DetailBlock title="Gewicht">
            <KeyValueList dense>
              <KeyValueRow
                label="Gewogen"
                value={row?.weightKg == null ? NO_VALUE : `${fmt2(row.weightKg)}\u00a0kg`}
              />
              <KeyValueRow label="Trend" value={trend === null ? NO_VALUE : `${fmt1(trend)}\u00a0kg`} />
            </KeyValueList>
            {!!shots?.length && (
              <ul role="list" className="mt-2 flex flex-wrap gap-2">
                {shots.map((p) => (
                  <li key={p.id}>
                    <ProgressImage
                      photo={p}
                      size="thumb"
                      alt={p.pose ? `Foto, ${p.pose}` : 'Foto'}
                      className="aspect-3/4 w-16 rounded-md"
                    />
                  </li>
                ))}
              </ul>
            )}
          </DetailBlock>
          {note?.note && (
            <DetailBlock title="Notiz">
              <p className="text-sm">{note.note}</p>
            </DetailBlock>
          )}
        </div>
      </div>
    </DetailPanel>
  );
}
