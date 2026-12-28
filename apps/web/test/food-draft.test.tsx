import { uuidv7, type CustomFood } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { draftFromFood, foodDrafts, readOwnFood, startNewFood } from '@/db/foodDraft';
import { isDraftStale } from '@/db/editorDraft';
import { localOnlyData } from '@/db/localOnly';
import { saveUserPortion } from '@/db/portions';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { foodStart } from '@/features/foods/customFoodForm';
import { findNameTitle, renameTo, shownName } from './rename';

/**
 * What only the own food editor has of the device drafts (`editor-draft-twin` holds the rules it shares with
 * the meal and training editors): a change from another device is never overwritten without a question, also
 * one of a portion added on the food page; the way of a new food; the word of its footer.
 */

vi.mock('@/app/session', () => ({ useDb: () => phone }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
  navigate: vi.fn(),
  blocked: false,
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => route.navigate,
  useParams: () => route.params,
  useSearch: () => route.search,
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
  useBlocker: () => ({ status: route.blocked ? 'blocked' : 'idle' }),
}));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => 'off' }));
vi.mock('@/components/NotFoundPage', () => ({ NotFoundPage: () => <p>nicht gefunden</p> }));

const quark = {
  name: 'Magerquark',
  brand: null,
  barcode: null,
  unit: 'g' as const,
  nutrients: { ENERCC: 67 },
  portions: [{ label: 'Becher', grams: 250 }],
};
let phone: UserDb;
let tablet: UserDb;
beforeEach(() => {
  phone = new UserDb(`food-draft-phone-${uuidv7()}`);
  tablet = new UserDb(`food-draft-tablet-${uuidv7()}`);
  route.search = {};
  route.blocked = false;
  route.navigate.mockReset();
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
/** What the sync does with a table: every newer record of one device lands on the other as it is. */
async function sync(from: UserDb, to: UserDb) {
  for (const table of ['customFoods', 'foodPortions'] as const)
    for (const record of await from[table].toArray()) {
      const own = await to[table].get(record.id);
      if (!own || own.updatedAt < record.updatedAt) await to[table].put(record as never);
    }
}
/** An own food both devices have; the editor of the phone shows it. */
async function onBoth(): Promise<string> {
  const id = uuidv7();
  await saveRecord(phone, 'customFoods', { id, ...quark });
  await sync(phone, tablet);
  route.params = { id };
  return id;
}
const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Speichern' });

describe('two devices change one own food', () => {
  it('"Speichern" never overwrites the other device without a question', async () => {
    const id = await onBoth();
    render(<CustomFoodPage />);
    await renameTo('Quark');
    await settle();
    await patchRecord(tablet, 'customFoods', id, { nutrients: { ENERCC: 72 } });
    await act(() => sync(tablet, phone));
    await screen.findByRole('button', { name: 'Meine Änderungen behalten' });
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
    await waitFor(async () => expect(await shownName()).toBe('Magerquark'));
    expect(screen.getByLabelText<HTMLInputElement>('Kalorien').value).toBe('72');
    // The change again, on the food as it is now: both are kept.
    await renameTo('Quark');
    fireEvent.click(saveButton());
    await waitFor(async () =>
      expect(await phone.customFoods.get(id)).toMatchObject({ name: 'Quark', nutrients: { ENERCC: 72 } }),
    );
  });

  it('an untouched form takes the other change over without a word', async () => {
    const id = await onBoth();
    render(<CustomFoodPage />);
    await findNameTitle();
    await patchRecord(tablet, 'customFoods', id, { brand: 'Molkerei' });
    await act(() => sync(tablet, phone));
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Marke (optional)').value).toBe('Molkerei'),
    );
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
    expect(saveButton().disabled).toBe(true);
  });

  it('a portion of the food page changed or deleted on the other device asks too', async () => {
    const id = await onBoth();
    await saveUserPortion(phone, id, { label: 'Löffel', grams: 20 });
    await sync(phone, tablet);
    const [portion] = await tablet.foodPortions.toArray();
    render(<CustomFoodPage />);
    await renameTo('Quark');
    await settle();
    await patchRecord(tablet, 'foodPortions', portion!.id, { grams: 25 });
    await act(() => sync(tablet, phone));
    fireEvent.click(await screen.findByRole('button', { name: 'Meine Änderungen behalten' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull());
    await deleteRecord(tablet, 'foodPortions', portion!.id);
    await act(() => sync(tablet, phone));
    fireEvent.click(await screen.findByRole('button', { name: 'Neu laden' }));
    await waitFor(() => expect(screen.queryByText('Löffel')).toBeNull());
    expect(screen.getByText('Becher')).toBeTruthy();
  });

  it('two changes that cancel out in the sum of the versions still count as a change', async () => {
    const id = await onBoth();
    const at = (await phone.customFoods.get(id))!.updatedAt;
    const portion = (updatedAt: number) => ({
      id: uuidv7(),
      foodId: id,
      label: 'Löffel',
      grams: 20,
      updatedAt,
      deleted: false,
    });
    const old = portion(at);
    await phone.foodPortions.put(old);
    const before = (await readOwnFood(phone, id))!;
    const draft = draftFromFood(before, foodStart(before, before.added));
    expect(isDraftStale(draft, (await readOwnFood(phone, id))!)).toBe(false);
    // The food saved later, the portion replaced by one of a device whose clock is behind.
    await phone.customFoods.update(id, { updatedAt: at + 500 });
    await phone.foodPortions.put({ ...old, deleted: true, updatedAt: at + 1 });
    await phone.foodPortions.put(portion(at - 500));
    expect(isDraftStale(draft, (await readOwnFood(phone, id))!)).toBe(true);
  });

  it('a food deleted on the other device is not brought back', async () => {
    const id = await onBoth();
    render(<CustomFoodPage />);
    await renameTo('Quark');
    await settle();
    await deleteRecord(tablet, 'customFoods', id);
    await act(() => sync(tablet, phone));
    await screen.findByText('nicht gefunden');
    expect((await phone.customFoods.get(id))!.deleted).toBe(true);
  });

  it('a field this app version does not know stays on saving', async () => {
    const id = await onBoth();
    const stored = (await phone.customFoods.get(id))!;
    await phone.customFoods.put({ ...stored, later: 'x' } as CustomFood);
    render(<CustomFoodPage />);
    await renameTo('Quark');
    fireEvent.click(saveButton());
    await waitFor(async () =>
      expect(await phone.customFoods.get(id)).toMatchObject({ name: 'Quark', later: 'x' }),
    );
  });
});

describe('the draft of an own food', () => {
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;

  it('every field of a new food survives a reload, also a half typed portion', async () => {
    const id = await startNewFood(phone, foodStart(null));
    route.params = { id };
    const view = render(<CustomFoodPage />);
    await renameTo('Riegel');
    type('Marke (optional)', 'Marke');
    type('Barcode (optional)', '4006040123453');
    fireEvent.click(screen.getByRole('radio', { name: 'pro Portion' }));
    type('Portionsgröße', '45');
    type('Kalorien', '175');
    type('Bezeichnung', 'Stück');
    await settle();
    view.unmount();
    // It would be lost with the device data, so the warning there counts it.
    expect((await localOnlyData(phone)).drafts).toBe(1);
    render(<CustomFoodPage />);
    expect(await shownName()).toBe('Riegel');
    expect(value('Marke (optional)')).toBe('Marke');
    expect(value('Barcode (optional)')).toBe('4006040123453');
    expect(value('Portionsgröße')).toBe('45');
    expect(value('Kalorien')).toBe('175');
    expect(value('Bezeichnung')).toBe('Stück');
    type('Bezeichnung', '');
    fireEvent.click(saveButton());
    await waitFor(async () =>
      expect(await phone.customFoods.get(id)).toMatchObject({
        name: 'Riegel',
        barcode: '4006040123453',
        portions: [{ label: 'Portion (45 g)', grams: 45 }],
      }),
    );
    expect(await foodDrafts.read(phone, id)).toBeNull();
  });

  it('the leave dialog offers no "Speichern" while a field holds a refused value', async () => {
    await onBoth();
    const view = render(<CustomFoodPage />);
    await findNameTitle();
    type('Barcode (optional)', '12');
    route.blocked = true;
    view.rerender(<CustomFoodPage />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Speichern' }).disabled).toBe(true);
  });

  it.each([
    [{}, 'Speichern'],
    [{ date: '2026-12-28', meal: 1 }, 'Speichern und eintragen'],
    [{ date: '2026-12-28', meal: 1, into: 'meal:m1' }, 'Speichern und hinzufügen'],
  ])(
    'the footer of a new food with %o reads "%s"; one that logs goes on to its food page',
    async (search, word) => {
      route.search = search;
      const id = await startNewFood(phone, foodStart({ ...quark, name: 'Quark' }));
      route.params = { id };
      render(<CustomFoodPage />);
      fireEvent.click(await screen.findByRole('button', { name: word }));
      await waitFor(async () => expect((await phone.customFoods.get(id))?.name).toBe('Quark'));
      if ('date' in search)
        await waitFor(() =>
          expect(route.navigate).toHaveBeenCalledWith({
            to: '/food/$foodId',
            params: { foodId: id },
            search: expect.objectContaining(search),
            replace: true,
          }),
        );
    },
  );
});

describe('/custom-food/new', () => {
  it('starts the draft with the barcode and keeps the target and the label camera in the URL', async () => {
    route.params = { id: 'new' };
    const target = { date: '2026-12-28', meal: 1, dm: 'd1', into: 'meal:m1', label: '1' };
    route.search = { ...target, barcode: '4006040123453' };
    render(<CustomFoodPage />);
    await waitFor(() => expect(route.navigate).toHaveBeenCalledTimes(1));
    const to = route.navigate.mock.calls[0]![0] as { params: { id: string } };
    expect(to).toMatchObject({ to: '/custom-food/$id', search: target, replace: true });
    expect((await foodDrafts.read(phone, to.params.id))!.barcode).toBe('4006040123453');
  });
});
