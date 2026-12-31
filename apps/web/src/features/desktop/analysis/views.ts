import { N } from '@ft/shared';
import { useStored } from '@/components/desktop/period';
import { MEASURES } from '../shared/measures';

export interface View {
  name: string;
  keys: string[];
}
export const START_VIEWS: View[] = [
  { name: 'Gewicht und Kalorien', keys: ['weight', 'kcal'] },
  { name: 'Makros', keys: [N.protein, N.carbs, N.fat] },
  { name: 'Training und Protein', keys: [N.protein, 'training'] },
  { name: 'Schritte und Gewicht', keys: ['weight', 'steps'] },
  { name: 'Zucker und Kalorien', keys: ['kcal', N.sugar] },
];
export const known = (keys: readonly string[]) => MEASURES.map((m) => m.key).filter((k) => keys.includes(k));

/** The chosen measures of the whole page, always in the same order. */
export function usePicked() {
  const [stored, setKeys] = useStored<string[]>('analysis.picked', START_VIEWS[0]!.keys);
  const keys = known(stored);
  return {
    keys,
    setKeys,
    add: (key: string) => setKeys(known([...keys, key])),
    drop: (key: string) => setKeys(keys.filter((k) => k !== key)),
  };
}
export type Picked = ReturnType<typeof usePicked>;
