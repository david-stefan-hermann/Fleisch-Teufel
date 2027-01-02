import { uuidv7, type FoodEntry, type MealItem } from '@ft/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveChosen } from '@/features/desktop/plan/actions';
import { saveMealWithToast } from '@/features/diary/mealActions';

/* A newly saved meal offers "Rückgängig" everywhere on the desktop; the phone only says it was saved. */

const desktop = vi.hoisted(() => ({ on: true }));
vi.mock('@/hooks/useDesktop', async (original) => ({
  ...(await original<object>()),
  isDesktopNow: () => desktop.on,
}));
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), undo: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify, notifyCopied: vi.fn(), ACTION_MS: 10_000 }));

let db: UserDb;
const item: MealItem = {
  foodId: null,
  source: 'quick',
  name: 'Apfel',
  brand: null,
  grams: null,
  portionLabel: null,
  portionGrams: null,
  quantity: 1,
  per100: null,
  nutrients: { ENERCC: 50 },
};
beforeEach(() => {
  db = new UserDb(`desk-new-${uuidv7()}`);
  vi.clearAllMocks();
  desktop.on = true;
});

const live = async () => (await db.meals.toArray()).filter((m) => !m.deleted);
const ways: [string, () => Promise<void>][] = [
  ['the week plan', () => saveChosen({ db } as Parameters<typeof saveChosen>[0], 'Neu', [item])],
  ['the diary', () => saveMealWithToast(db, 'Neu', [item as FoodEntry])],
];

describe.each(ways)('a meal saved from %s', (_, save) => {
  it('offers "Rückgängig" on the desktop', async () => {
    await save();
    expect(notify.undo).toHaveBeenCalledWith('„Neu“ gespeichert', expect.any(Function));
    expect(await live()).toHaveLength(1);
    (notify.undo.mock.lastCall![1] as () => void)();
    await vi.waitFor(async () => expect(await live()).toHaveLength(0));
  });

  it('says only "gespeichert" on the phone', async () => {
    desktop.on = false;
    await save();
    expect(notify.success).toHaveBeenCalledWith('„Neu“ gespeichert');
    expect(notify.undo).not.toHaveBeenCalled();
  });
});
