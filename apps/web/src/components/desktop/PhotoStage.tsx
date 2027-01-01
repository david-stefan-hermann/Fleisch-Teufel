import type { ReactNode } from 'react';
import { RowBox } from './RowBox';

/** The box of a photo inside a tile: it takes the free height (at least `rows` rows), the photo fits in. */
export function PhotoStage({ rows, children }: { rows: number; children: ReactNode }) {
  return (
    <RowBox rows={rows} fill className="mx-4 overflow-hidden rounded-lg bg-muted/60" data-photo-stage="">
      {children}
    </RowBox>
  );
}
