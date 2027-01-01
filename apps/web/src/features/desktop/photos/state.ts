/**
 * What is chosen on the photo pages. Kept in the browser and part of its history (`trailed`), never in the address:
 * photos are private. The frame imports this file, so the history knows these choices before a page shows.
 */
import type { ISODate } from '@ft/shared';
import { trailed } from '@/components/desktop/trail';

export interface PhotoRef {
  id: string;
  date: ISODate;
}
export interface Pair {
  a: PhotoRef | null;
  b: PhotoRef | null;
  /** Chosen in "Alle Fotos": shown also outside this period ("from to"). */
  keep?: string;
}

export const photoView = trailed<'vergleich' | 'zeitraffer'>('photos.view', 'vergleich', {
  path: '/photos',
  fits: (v) => v === 'vergleich' || v === 'zeitraffer',
});
/** null: all poses. One for both pages. */
export const photoPose = trailed<string | null>('photos.pose', null, {
  fits: (v) => v === null || typeof v === 'string',
});
export const photoPair = trailed<Pair>(
  'photos.pair',
  { a: null, b: null },
  {
    path: '/photos',
    same: (x, y) => x?.a?.id === y?.a?.id && x?.b?.id === y?.b?.id,
    fits: (v) => typeof v === 'object' && v !== null && 'a' in v && 'b' in v,
  },
);

export const refOf = (p: PhotoRef): PhotoRef => ({ id: p.id, date: p.date });
