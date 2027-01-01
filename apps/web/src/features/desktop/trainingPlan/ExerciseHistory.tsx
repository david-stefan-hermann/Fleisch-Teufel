/** What was done with an exercise: the best weight over time and the last trainings, beside its 3D view. */
import { valuesIn, type ISODate } from '@ft/shared';
import { TimeChart } from '@/components/desktop/TimeChart';
import { EmptyState } from '@/components/Page';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { clipFor, useCatalog } from '@/lib/exerciseCatalog';
import { today as appToday } from '@/lib/day';
import { fmtDayDotYear } from '@/lib/format';
import { ExerciseWindow } from './ExerciseWindow';
import { loadText } from './loads';
import { exerciseNamed, type PlanContextValue } from './planContext';

const SHOWN = 8;
const weight = (load: string) => {
  const n = Number.parseFloat(load.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};
/** Warm-up sets first, then by their number. */
const setOrder = (a: string, b: string) =>
  Number(!a.startsWith('W')) - Number(!b.startsWith('W')) ||
  Number(a.replace('W', '')) - Number(b.replace('W', ''));

export function ExerciseHistory({
  name,
  context: { plan, past },
  onClose,
}: {
  name: string;
  context: PlanContextValue;
  onClose: () => void;
}) {
  const catalog = useCatalog();
  const exercise = exerciseNamed(plan, name);
  const times = past.flatMap(({ session, rows }) => {
    const values = valuesIn(rows, { id: exercise?.id ?? null, name });
    const sets = Object.entries(values ?? {}).sort(([a], [b]) => setOrder(a, b));
    return sets.length ? [{ session, sets }] : [];
  });
  const best = new Map<ISODate, number>(
    times.flatMap(({ session, sets }) => {
      const loads = sets.flatMap(([key, v]) => (key.startsWith('W') ? [] : (weight(v.l) ?? [])));
      return loads.length ? [[session.date, Math.max(...loads)] as const] : [];
    }),
  );
  const days = [...best.keys()];
  return (
    <ExerciseWindow title={name} clip={clipFor(name, exercise?.clip, catalog)} onClose={onClose}>
      <div className="grid h-full content-start gap-3 overflow-y-auto">
        {days.length > 1 && (
          <TimeChart
            label={`Bestes Gewicht, ${name}`}
            from={days[0]!}
            to={days.at(-1)!}
            panels={[
              {
                key: 'kg',
                title: 'Bestes Gewicht je Termin',
                unit: 'kg',
                height: 160,
                series: [{ key: 'kg', label: 'kg', color: 'var(--exercise)', kind: 'line', values: best }],
              },
            ]}
          />
        )}
        {times.length === 0 ? (
          <EmptyState compact title="Noch nie gemacht" />
        ) : (
          <KeyValueList>
            {times
              .slice(-SHOWN)
              .reverse()
              .map(({ session, sets }) => (
                <KeyValueRow
                  key={session.id}
                  label={`${fmtDayDotYear(session.date, appToday())} ${session.unitName?.split(' ')[0] ?? ''}`}
                  value={
                    <span className="flex flex-wrap justify-end gap-x-3">
                      {sets.map(([key, v]) => (
                        <span key={key}>{v.l ? `${loadText(v.l)} × ${v.r}` : v.r}</span>
                      ))}
                    </span>
                  }
                />
              ))}
          </KeyValueList>
        )}
      </div>
    </ExerciseWindow>
  );
}
