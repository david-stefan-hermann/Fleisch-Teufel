/** What the column of today writes. */
import { allOut, shownSets, timerState, type SetCell } from '@ft/shared';
import { useDb } from '@/app/session';
import { undoChange } from '@/db/change';
import * as tp from '@/db/trainingPlan';
import { notify } from '@/lib/notify';
import { todayValue, type Group } from './sheetModel';

export type InTurn = <T>(fn: () => Promise<T>) => Promise<T | undefined>;

export function useSetWrites(ref: tp.TodayOf, inTurn: InTurn) {
  const db = useDb();
  /** Starts the clock after a tick of today, if it does not run. Reads what is stored: two ticks in a row count once. */
  const startClock = async () => {
    const open = tp.openSessionOf(await tp.readOpen(db, ref.planId), ref.unitId);
    if (open?.session.date === ref.today && timerState(open.session.log) !== 'running')
      await tp.tapClock(db, ref);
  };
  /** The toast when typing an x made every set of the exercise one. */
  const saidLeftOut = (
    g: Group,
    key: string,
    typed: Partial<tp.CellText>,
    change: Awaited<ReturnType<typeof tp.typeSet>>,
  ) => {
    const sets = g.row ? shownSets(g.row).sets : {};
    const cells = Object.fromEntries(
      g.keys.map((k): [string, SetCell | undefined] => [
        k,
        k === key ? ({ ...sets[k], ...typed } as SetCell) : sets[k],
      ]),
    );
    const all = Object.values(cells);
    if (g.kind !== 'planned' || g.skipped || !change.length || all.some((c) => !c)) return;
    if (allOut(cells as Record<string, SetCell>))
      notify.undo(`„${g.name}“ heute weggelassen`, () => void undoChange(db, change));
  };
  const type = async (g: Group, key: string, typed: Partial<tp.CellText>) => {
    const change = await tp.typeSet(db, ref, g.exerciseId, key, typed);
    saidLeftOut(g, key, typed, change);
  };
  const tick = async (g: Group, key: string, ticked: boolean, typed: Partial<tp.CellText> = {}) => {
    const now = todayValue(g, key);
    const l = typed.l ?? now.l;
    const r = typed.r ?? now.r;
    if (ticked && (!r || r === 'x' || l === 'x')) return;
    const change = await tp.tickSet(db, ref, g.exerciseId, key, ticked, g.fill[key]);
    // A set that was ticked already is no work: a clock that stands is left alone.
    if (ticked && change.length) await startClock();
  };
  return {
    type: (g: Group, key: string, typed: Partial<tp.CellText>) => void inTurn(() => type(g, key, typed)),
    tick: (g: Group, key: string, ticked: boolean) => void inTurn(() => tick(g, key, ticked)),
    /** Enter in a cell: saves what was typed and ticks the set. */
    enter: (g: Group, key: string, typed: Partial<tp.CellText>) =>
      void inTurn(async () => {
        if (Object.keys(typed).length) await type(g, key, typed);
        await tick(g, key, true, typed);
      }),
  };
}
export type SetWrites = ReturnType<typeof useSetWrites>;
