import type { FoodEntry } from '@ft/shared';

/**
 * How the table changes and deletes entries: through the page, which first settles the page of the phone's app that is open
 * on one of them (`settle` of `usePanelPhone`). Both are false when nothing was written: the person keeps editing there, or
 * it failed (its toast is up).
 */
export type ChangeRows = (list: readonly FoodEntry[], write: () => Promise<unknown>) => Promise<boolean>;
/** `name`: what they are together (“Mittagessen”). */
export type RemoveRows = (list: readonly FoodEntry[], name?: string) => Promise<boolean>;
