import { pinId, uuidv7, type Food, type MealItem } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIPBOARD_KEY, type Clipboard } from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { setPinned } from '@/db/pins';
import { saveRecord } from '@/db/write';
import { CustomFoodsPage } from '@/features/foods/CustomFoodsPage';
import { MealItemCard } from '@/features/meals/IngredientCard';
import { MealsPage } from '@/features/meals/MealsPage';
import { usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';

/**
 * Block 3 of the pin plan on the screen: the list pages order by the pins as they opened (D5), the swipe's
 * keyboard buttons copy (one toast) and pin (a catalog product is kept on the device), ingredient cards.
 */

const toasts = vi.hoisted(() => ({ plain: [] as string[], undo: [] as [string, () => void][] }));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((m: string) => void toasts.plain.push(m), {
    success: () => 0,
    error: (m: string) => void toasts.plain.push(`error: ${m}`),
    undo: (m: string, fn: () => void) => void toasts.undo.push([m, fn]),
    dismiss: () => {},
  });
  return { ...real, notify, notifyCopied: (name: string) => notify(`„${name}“ kopiert`) };
});
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, 'aria-label': label }: { children?: ReactNode; 'aria-label'?: string }) => (
    <a href="#" aria-label={label}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));

let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`fpu-${uuidv7()}`);
  toasts.plain.length = 0;
  toasts.undo.length = 0;
});
afterEach(() => cleanup());

const item = (name: string, foodId: string | null = `bls:${name}`): MealItem => ({
  foodId,
  source: 'bls',
  name,
  brand: null,
  grams: 120,
  portionLabel: 'Stück',
  portionGrams: 60,
  quantity: 2,
  per100: { ENERCC: 100 },
  nutrients: { ENERCC: 120 },
});

async function saveMeal(name: string) {
  const id = uuidv7();
  await saveRecord(sessionDb, 'meals', { id, name, items: [item('Ei')], photoId: null, cookedGrams: null });
  return id;
}

/** The row titles of a list, in order. */
const titles = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((li) => li.querySelector('a .font-medium')?.textContent);

const clipboard = async () => (await sessionDb.kv.get(CLIPBOARD_KEY))?.value as Clipboard | undefined;

describe('/meals: pinned first, the order settles when the page opens again (D5)', () => {
  it('shows the mark at once, keeps the row in place, and puts it first on the next visit', async () => {
    await saveMeal('Apfelpfannkuchen');
    const zz = await saveMeal('Zucchini-Auflauf');
    const first = render(<MealsPage />);
    const list = await screen.findByRole('list', { name: 'Meals' });
    await waitFor(() => expect(titles(list)).toEqual(['Apfelpfannkuchen', 'Zucchini-Auflauf']));

    await act(() => setPinned(sessionDb, { kind: 'meal', ref: zz, name: 'Zucchini-Auflauf' }, true));
    const zRow = screen.getByText('Zucchini-Auflauf').closest('a')!;
    await waitFor(() => expect(within(zRow).getByRole('img', { name: 'angepinnt' })).toBeTruthy());
    // Same order while the page shows.
    expect(titles(list)).toEqual(['Apfelpfannkuchen', 'Zucchini-Auflauf']);
    first.unmount();

    render(<MealsPage />);
    const again = await screen.findByRole('list', { name: 'Meals' });
    await waitFor(() => expect(titles(again)).toEqual(['Zucchini-Auflauf', 'Apfelpfannkuchen']));
  });

  it('copies a meal at 1× as a group and pins it from the row (the swipe keyboard buttons)', async () => {
    const id = await saveMeal('Rührei');
    render(<MealsPage />);
    fireEvent.click(await screen.findByRole('button', { name: '„Rührei“ kopieren' }));
    await waitFor(() => expect(toasts.plain).toEqual(['„Rührei“ kopiert']));
    expect(await clipboard()).toMatchObject({ kind: 'group', mealId: id, name: 'Rührei' });

    fireEvent.click(screen.getByRole('button', { name: '„Rührei“ anpinnen' }));
    await waitFor(() => expect(toasts.undo.map((t) => t[0])).toEqual(['„Rührei“ angepinnt']));
    expect((await sessionDb.pins.get(pinId('meal', id)))?.deleted).toBe(false);
    // The picture is named like the one of a saved training on /trainings.
    expect(screen.getByRole('img', { name: 'Meal' })).toBeTruthy();
  });
});

describe('/custom-foods', () => {
  it('copies an own food at its default portion and unpins with one toast each', async () => {
    const id = uuidv7();
    await saveRecord(sessionDb, 'customFoods', {
      id,
      name: 'Proteinriegel',
      brand: null,
      barcode: null,
      unit: 'g',
      nutrients: { ENERCC: 400 },
      portions: [{ label: 'Riegel', grams: 45 }],
    });
    await setPinned(sessionDb, { kind: 'food', ref: id, name: 'Proteinriegel' }, true);
    render(<CustomFoodsPage />);
    const row = (await screen.findByText('Proteinriegel')).closest('a')!;
    expect(within(row).getByRole('img', { name: 'angepinnt' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '„Proteinriegel“ kopieren' }));
    await waitFor(() => expect(toasts.plain).toEqual(['„Proteinriegel“ kopiert']));
    expect((await clipboard())?.items[0]).toMatchObject({
      foodId: id,
      portionLabel: 'Riegel',
      portionGrams: 45,
      quantity: 1,
      grams: 45,
    });

    fireEvent.click(screen.getByRole('button', { name: '„Proteinriegel“ nicht mehr anpinnen' }));
    await waitFor(() =>
      expect(toasts.undo.map((t) => t[0])).toEqual(['„Proteinriegel“ nicht mehr angepinnt']),
    );
    // Unpinning leaves a tombstone (it syncs); the own food stays.
    expect((await sessionDb.pins.get(pinId('food', id)))?.deleted).toBe(true);
    expect((await sessionDb.customFoods.get(id))?.deleted).toBe(false);
  });
});

describe('a catalog product pinned from a search row', () => {
  const nugat: Food = {
    id: 'off:4000417025005',
    source: 'off',
    sourceId: '4000417025005',
    name: 'Nugat',
    nameEn: null,
    brand: 'Ritter Sport',
    group: null,
    unit: 'g',
    nutrients: { ENERCC: 496 },
    portions: [],
  };

  function Row() {
    const swipe = useRowSwipe(usePinIndex());
    const s = swipe.food(nugat, { portionLabel: '100 g', portionGrams: 100, quantity: 1 });
    return s.pin ? (
      <button type="button" onClick={() => void s.pin!.onToggle()}>
        {s.pin.label}
      </button>
    ) : null;
  }

  it('is stored on the device with its pin, so it shows offline', async () => {
    render(<Row />);
    fireEvent.click(await screen.findByRole('button', { name: '„Nugat“ anpinnen' }));
    await waitFor(async () =>
      expect(await sessionDb.foodCache.get(nugat.id)).toMatchObject({ name: 'Nugat' }),
    );
    expect(await sessionDb.pins.get(pinId('food', nugat.id))).toMatchObject({
      name: 'Nugat',
      deleted: false,
    });
    await screen.findByRole('button', { name: '„Nugat“ nicht mehr anpinnen' });
  });
});

describe('ingredient cards (meal editor, diary group editor)', () => {
  function Card({ it }: { it: MealItem }) {
    const swipe = useRowSwipe(usePinIndex());
    return (
      <MealItemCard
        item={it}
        removable
        targets={{} as never}
        onChange={() => {}}
        onCommit={() => {}}
        onRemove={() => {}}
        swipe={swipe.item(it)}
      />
    );
  }

  it('copies the ingredient as it is and pins its food; the mark follows', async () => {
    render(<Card it={item('Brötchen', 'bls:B101000')} />);
    fireEvent.click(await screen.findByRole('button', { name: '„Brötchen“ kopieren' }));
    await waitFor(() => expect(toasts.plain).toEqual(['„Brötchen“ kopiert']));
    expect((await clipboard())?.items[0]).toMatchObject({ foodId: 'bls:B101000', quantity: 2, grams: 120 });
    fireEvent.click(screen.getByRole('button', { name: '„Brötchen“ anpinnen' }));
    await screen.findByRole('img', { name: 'angepinnt' });
    expect(await sessionDb.pins.get(pinId('food', 'bls:B101000'))).toMatchObject({ deleted: false });
  });

  it('an ingredient without food and without values per 100 g copies but has no pin', async () => {
    render(<Card it={{ ...item('Rest'), foodId: null, per100: null }} />);
    await screen.findByRole('button', { name: '„Rest“ kopieren' });
    expect(screen.queryByRole('button', { name: '„Rest“ anpinnen' })).toBeNull();
  });
});
