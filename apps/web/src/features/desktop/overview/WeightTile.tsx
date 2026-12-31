import { round } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { GoalTile } from '@/components/desktop/GoalTile';
import { sparkValues } from '@/components/desktop/grain';
import { usePeriod } from '@/components/desktop/period';
import { StatTile } from '@/components/desktop/StatTile';
import { BEFORE } from '@/components/desktop/words';
import { fmt1, fmtFixed, fmtMonth, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { periodChange, trendChange, weightState } from './weightGoal';

/** The way to the target weight; it always counts from today on, whatever period is chosen. */
export function WeightTile() {
  const desk = useDesk();
  const { from, to, prev, days, compare } = usePeriod();
  const navigate = useNavigate();
  const open = () => void navigate({ to: '/weight' });
  const state = weightState(desk);
  const change = periodChange(desk, from, to);
  const before = days > 1 && compare && prev ? trendChange(desk, prev.from, prev.to) : null;

  if (!state?.goal) {
    const kg = (v: string) => (v === NO_VALUE ? v : `${v}\u00a0kg`);
    return (
      <StatTile
        className="col-span-2"
        label="Gewicht"
        value={state ? fmtFixed(state.now, 1) : NO_VALUE}
        unit={state ? 'kg' : undefined}
        sub={state ? `${change.label} ${kg(change.value)}` : 'Noch kein Gewicht eingetragen'}
        spark={
          state
            ? sparkValues(from, to, { of: (r) => (r.weightKg === null ? null : round(r.weightKg, 1)) }, desk)
            : undefined
        }
        onOpen={open}
      />
    );
  }
  const { start, now, last, goal } = state;
  return (
    <GoalTile
      className="col-span-2"
      label="Gewicht"
      now={{ value: fmtFixed(now, 1), unit: 'kg', sub: `zuletzt gewogen ${fmt1(last)}\u00a0kg` }}
      rest={{ value: fmtFixed(goal.rest, 1), unit: 'kg' }}
      when={goal.reached ? fmtMonth(goal.reached) : NO_VALUE}
      start={`${fmt1(start)}\u00a0kg`}
      end={`${fmt1(goal.target)}\u00a0kg`}
      done={goal.done}
      change={{ ...change, unit: 'kg', sub: before ? `${BEFORE} ${before}\u00a0kg` : undefined }}
      onOpen={open}
    />
  );
}
