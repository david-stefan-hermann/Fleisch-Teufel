import { energyBreakdown, type Food } from '@ft/shared';
import { useEffect, useState } from 'react';
import { useDb } from '@/app/session';
import { CompareTable } from '@/components/desktop/CompareTable';
import { EnergySplitBar } from '@/components/NutrientBreakdown';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getFood } from '@/foods/foodService';
import { fmt0, fmtGrams, fmtKcal } from '@/lib/format';
import { BASES } from '../meals/rows';
import { COMPARE_ROWS } from './compareRows';
import { basisGrams, valueOf, type Basis, type FoodRow } from './rows';

/** The rows with all values of their foods, as far as the server has them. */
function useFull(rows: readonly FoodRow[], open: boolean): readonly FoodRow[] {
  const db = useDb();
  const [full, setFull] = useState<ReadonlyMap<string, Food>>(new Map());
  const ids = rows.map((r) => r.food.id).join(' ');
  useEffect(() => {
    if (!open) return;
    let live = true;
    void Promise.all(ids.split(' ').map((id) => getFood(db, id))).then((found) => {
      if (live) setFull(new Map(found.flatMap((f) => (f ? [[f.id, f] as const] : []))));
    });
    return () => {
      live = false;
    };
  }, [db, ids, open]);
  return rows.map((r) => ({ ...r, food: full.get(r.food.id) ?? r.food }));
}

/** Two to four foods side by side, all for the same amount; a bar measures itself at the highest value of its row. */
export function FoodCompare({
  rows,
  basis,
  onBasis,
  open,
  onOpenChange,
}: {
  rows: readonly FoodRow[];
  basis: Basis;
  onBasis: (b: Basis) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const full = useFull(rows, open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Lebensmittel vergleichen</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <RangeSwitch label="Menge" options={BASES} value={basis} onChange={onBasis} className="w-80" />
          <CompareTable
            columns={full.map((r) => {
              const g = basisGrams(r, basis);
              return {
                key: r.food.id,
                name: r.food.name,
                detail: g === null ? 'keine Portion' : `${fmt0(g)} ${r.food.unit}`,
                extra: <EnergySplitBar breakdown={energyBreakdown(r.food.nutrients)} className="mt-2 mb-0" />,
              };
            })}
            lines={COMPARE_ROWS.map((line) => ({
              key: line.code,
              label: line.label,
              color: line.color,
              values: full.map((r) => valueOf(r, line.code, basis)),
              format: (v) => (line.unit === 'kcal' ? fmtKcal(v) : fmtGrams(v, line.unit)),
            }))}
            foot={[{ label: 'Gegessen', cells: full.map((r) => `${fmt0(r.count)}×`) }]}
          />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
