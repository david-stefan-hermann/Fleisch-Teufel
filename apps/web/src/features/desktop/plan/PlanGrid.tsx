import { type ISODate } from '@ft/shared';
import { NewName } from '@/components/desktop/NewName';
import {
  WeekGrid,
  WeekGridAdd,
  WeekGridBand,
  WeekGridCell,
  WeekGridHead,
  WeekGridRow,
} from '@/components/desktop/WeekGrid';
import { HeadMenu } from '@/components/HeadMenu';
import { IconDiary } from '@/components/icons';
import type { PlanPlace } from '@/db/plan';
import { fmtDayDot, fmtDayLong, fmtWeekdayShort } from '@/lib/format';
import { EatenCard, MissedCard, PlannedCard, type CardHandlers } from './cards';
import { DayFoot } from './DayFoot';
import { cellOf, planKey, type PlanDay, type PlanRow } from './week';

interface DayActions {
  log: (date: ISODate) => unknown;
  open: (date: ISODate) => unknown;
  copy: (date: ISODate) => unknown;
  clear: (date: ISODate) => unknown;
}

/** Seven days by the meals: the standard ones, the own ones, a line for a new one, and the sums at the foot. */
export function PlanGrid({
  rows,
  days,
  today,
  marked,
  chosen,
  editing,
  placing,
  clip,
  on,
  onCell,
  onPaste,
  onDay,
  onName,
}: {
  rows: readonly PlanRow[];
  days: readonly PlanDay[];
  today: ISODate;
  marked: ReadonlySet<string>;
  chosen: string | null;
  /** The planned entry whose amount or text is being changed. */
  editing: string | null;
  /** Something of the search is chosen: a click in a cell plans it. */
  placing: boolean;
  /** The name of what was copied. */
  clip: string | null;
  on: CardHandlers;
  onCell: (place: PlanPlace) => void;
  /** `meal` null: each dish in its own meal. */
  onPaste: (date: ISODate, meal: PlanPlace | null) => void;
  onDay: DayActions;
  /** Adds an own meal; a text refuses the name. */
  onName: (name: string) => unknown;
}) {
  const stateOf = (key: string) => ({ chosen: chosen === key, marked: marked.has(key) });
  return (
    <WeekGrid label="Wochenplan">
      <WeekGridBand head>
        {days.map((d) => (
          <WeekGridHead
            key={d.date}
            day={d.date}
            title={fmtWeekdayShort(d.date)}
            subtitle={fmtDayDot(d.date)}
            today={d.date === today}
            menu={
              <HeadMenu
                label={`Aktionen für ${fmtDayLong(d.date)}`}
                items={[
                  d.date === today &&
                    d.loggable && {
                      kind: 'add',
                      label: 'Geplantes eintragen',
                      onSelect: () => onDay.log(d.date),
                    },
                  {
                    kind: 'view',
                    label: 'Im Tagebuch öffnen',
                    icon: IconDiary,
                    onSelect: () => onDay.open(d.date),
                  },
                  clip !== null &&
                    !d.past && {
                      kind: 'paste',
                      label: `„${clip}“ einfügen`,
                      onSelect: () => onPaste(d.date, null),
                    },
                  {
                    kind: 'copy',
                    label: 'Tag kopieren',
                    disabled: d.empty,
                    onSelect: () => onDay.copy(d.date),
                  },
                  d.open > 0 && {
                    kind: 'destructive',
                    label: 'Tag leeren',
                    onSelect: () => onDay.clear(d.date),
                  },
                ]}
              />
            }
          />
        ))}
      </WeekGridBand>
      {rows.map(({ meal, name, cells }) => (
        <WeekGridRow key={`${meal.slot}:${meal.mealName ?? ''}`} name={name}>
          {cells.map(({ place, eaten, open, missed }) => {
            const { date } = place;
            const past = date < today;
            const where = `${name}, ${fmtDayLong(date)}`;
            return (
              <WeekGridCell
                key={date}
                label={where}
                cell={cellOf(place)}
                day={date}
                today={date === today}
                low={meal.mealName !== null}
              >
                {eaten.map((g) => (
                  <EatenCard
                    key={g.key}
                    group={g}
                    place={place}
                    mealName={name}
                    past={past}
                    state={stateOf(g.key)}
                    on={on}
                  />
                ))}
                {open.map((p) => (
                  <PlannedCard
                    key={p.entry.id}
                    planned={p}
                    mealName={name}
                    today={date === today}
                    state={stateOf(planKey(p.entry.id))}
                    editing={editing === p.entry.id}
                    on={on}
                  />
                ))}
                {missed.map((p) => (
                  <MissedCard
                    key={p.entry.id}
                    planned={p}
                    mealName={name}
                    state={stateOf(planKey(p.entry.id))}
                    on={on}
                  />
                ))}
                {!past && (
                  <WeekGridAdd
                    where={where}
                    quiet={eaten.length + open.length > 0}
                    placing={placing}
                    onAdd={() => onCell(place)}
                    paste={
                      clip === null
                        ? null
                        : { label: `„${clip}“ einfügen`, onPaste: () => onPaste(date, place) }
                    }
                  />
                )}
              </WeekGridCell>
            );
          })}
        </WeekGridRow>
      ))}
      <WeekGridBand wide>
        <NewName
          label="Eigene Mahlzeit"
          field="Name der Mahlzeit"
          maxLength={40}
          onAdd={onName}
          className="max-w-64"
        />
      </WeekGridBand>
      <WeekGridBand
        name={
          <>
            <span className="block h-9 max-xl:h-12">Kalorien</span>
            <span className="block">Protein</span>
          </>
        }
      >
        {days.map((d) => (
          <DayFoot key={d.date} day={d} today={d.date === today} />
        ))}
      </WeekGridBand>
    </WeekGrid>
  );
}
