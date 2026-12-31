import { fmt0 } from '@/lib/format';

/** "+120 kcal", "-3 Min.". */
export const signed = (v: number, unit: string) => `${v > 0 ? '+' : ''}${fmt0(v)}\u00a0${unit}`;
