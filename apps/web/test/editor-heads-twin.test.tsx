import { pinId, uuidv7, type CustomFood } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { foodDrafts, startNewFood } from '@/db/foodDraft';
import { newMealPlaceholder, readMealDraft, startNewMeal } from '@/db/mealDraft';
import { setPinned } from '@/db/pins';
import { readTrainingDraft, startNewTraining } from '@/db/trainingDraft';
import { patchRecord, saveRecord } from '@/db/write';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { foodStart } from '@/features/foods/customFoodForm';
import { MealEditor } from '@/features/meals/MealEditor';
import { IconDelete, IconPinned, IconSaveForReuse } from '@/components/icons';
import { confirmName, findNameTitle, openRename, renameTo } from './rename';
import { anatomy, closeMenu, headControls, lucideOf, openMenu, settledMenu } from './headMenu';

/**
 * Twins (plan `2026-12-koepfe-ein-menue.md`,
 * H1-f): the heads of the three editors of what the searches pin, the meal editor, the training editor and
 * the own food editor, are one head: one ⋯ ("Anpinnen", a separator, the red delete word) for a stored
 * record, nothing for a new one. The meal editor alone also has "Als Lebensmittel speichern" as the first item of its
 * ⋯, for a new meal too (there the only item, waiting for an ingredient). The pin acts at once with the toast of every pin (never through the draft
 * or "Speichern"), so "Verwerfen" keeps it; delete at once with undo; an open draft of a saved training
 * follows the pin (its record changes), so no `ConflictBanner` appears and the form stays mounted.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
}));
const blocker = vi.hoisted(() => ({
  status: 'idle' as 'idle' | 'blocked',
  reset: () => {},
  proceed: () => {},
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, 'aria-label': label }: { children?: ReactNode; 'aria-label'?: string }) => (
    <a href="#" aria-label={label}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useParams: () => route.params,
  useSearch: () => route.search,
  useBlocker: () => blocker,
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => 'off' }));
// A deleted record shows "nicht gefunden" (its page reads the sync state, which this test has not).
vi.mock('@/components/NotFoundPage', () => ({ NotFoundPage: () => <p>nicht gefunden</p> }));
const toasts = vi.hoisted(() => ({ undo: [] as { message: string; onUndo: () => void }[] }));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((...a: Parameters<typeof real.notify>) => real.notify(...a), real.notify, {
    undo: (message: string, onUndo: () => void) => {
      toasts.undo.push({ message, onUndo });
      return `undo-${toasts.undo.length}`;
    },
  });
  return { ...real, notify };
});

let sessionDb: UserDb;
const ids = { meal: '', training: '', food: '' };

beforeEach(async () => {
  sessionDb = new UserDb(`editor-heads-${uuidv7()}`);
  toasts.undo.length = 0;
  blocker.status = 'idle';
  route.params = {};
  route.search = {};
  ids.meal = uuidv7();
  await saveRecord(sessionDb, 'meals', {
    id: ids.meal,
    name: 'Overnight Oats',
    photoId: null,
    cookedGrams: null,
    items: [
      {
        foodId: 'bls:H',
        source: 'bls',
        name: 'Haferflocken',
        brand: null,
        grams: 60,
        portionLabel: '1 g',
        portionGrams: 1,
        quantity: 60,
        per100: { ENERCC: 370 },
        nutrients: { ENERCC: 222 },
      },
    ],
  });
  ids.training = await saveTraining(sessionDb, {
    name: 'Beintag',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
    ],
  });
  ids.food = uuidv7();
  await saveRecord(sessionDb, 'customFoods', {
    id: ids.food,
    name: 'Magerquark',
    brand: null,
    barcode: null,
    unit: 'g',
    nutrients: { ENERCC: 67, PROT625: 12, CHO: 4, FAT: 0.2 },
    portions: [],
  } as Omit<CustomFood, 'updatedAt' | 'deleted'> as CustomFood);
});
afterEach(() => cleanup());

const editors = {
  meal: async () => render(<MealEditor meal={(await sessionDb.meals.get(ids.meal))!} />),
  training: async () => {
    route.params = { templateId: ids.training };
    return render(<TrainingEditorPage />);
  },
  food: async () => {
    route.params = { id: ids.food };
    return render(<CustomFoodPage />);
  },
};
const NAMES = { meal: 'Overnight Oats', training: 'Beintag', food: 'Magerquark' };

const LABEL = /^Aktionen für /;
const banner = () => screen.getByRole('banner');
/** The pin item of the open editor's ⋯: its words, read with the menu open, then closed again. */
async function pinItemText(): Promise<string | undefined> {
  const menu = await openMenu(banner(), LABEL);
  const text = anatomy(menu).find((i) => i.text === 'Anpinnen' || i.text === 'Lösen')?.text;
  await closeMenu();
  return text;
}
/** Taps "Anpinnen" or "Lösen" in the head's ⋯. */
async function tapPin() {
  const menu = await openMenu(banner(), LABEL);
  fireEvent.click(within(menu).getByText(/^(Anpinnen|Lösen)$/));
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
}

/** The page's title (`NameTitle`, in the content): the same element while the form stays mounted. */
const nameField = () => within(screen.getByRole('main')).getByRole('button', { name: /, Name ändern$/ });
/** The name the title shows. */
const shownName = () =>
  nameField()
    .getAttribute('aria-label')!
    .replace(/, Name ändern$/, '');
const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));

/** Whether the thing an editor shows is pinned, read from the tables. */
async function pinned(kind: keyof typeof editors): Promise<boolean> {
  if (kind === 'training') return (await sessionDb.exerciseTemplates.get(ids.training))?.pinned === true;
  const ref = kind === 'meal' ? ids.meal : ids.food;
  const pin = await sessionDb.pins.get(pinId(kind, ref));
  return !!pin && !pin.deleted;
}

describe('the heads of the three editors are one head', () => {
  it('a stored record: one ⋯ with "Anpinnen", a separator and the delete word; a new one: nothing (a meal: "als Lebensmittel")', async () => {
    const menus: Record<string, ReturnType<typeof anatomy>> = {};
    for (const kind of ['meal', 'training', 'food'] as const) {
      const view = await editors[kind]();
      await within(await screen.findByRole('banner')).findByRole('button', { name: LABEL });
      expect(headControls()).toEqual(['menu']);
      menus[kind] = await settledMenu(banner(), LABEL);
      view.unmount();
    }
    const asFood = {
      kind: 'menuitem',
      text: 'Als Lebensmittel speichern',
      icon: lucideOf(<IconSaveForReuse />),
      red: false,
      disabled: false,
    };
    expect(menus.meal![0]).toEqual(asFood);
    // Beside that item of the meal alone, the three menus are one.
    menus.meal = menus.meal!.slice(1);
    expect(menus.meal).toEqual([
      { kind: 'menuitem', text: 'Anpinnen', icon: lucideOf(<IconPinned />), red: false, disabled: false },
      { kind: 'separator' },
      { kind: 'menuitem', text: 'Meal löschen', icon: lucideOf(<IconDelete />), red: true, disabled: false },
    ]);
    // The same anatomy; only the word that names the thing differs.
    const neutral = (rows: ReturnType<typeof anatomy>) =>
      rows.map((r) => ({
        ...r,
        text: r.text?.replace(/^(Meal|Training|Lebensmittel) löschen$/, '… löschen'),
      }));
    expect(neutral(menus.training!)).toEqual(neutral(menus.meal!));
    expect(neutral(menus.food!)).toEqual(neutral(menus.meal!));
    expect(menus.training![2]!.text).toBe('Training löschen');
    expect(menus.food![2]!.text).toBe('Lebensmittel löschen');

    const newMeal = await startNewMeal(sessionDb);
    const m = render(<MealEditor meal={newMealPlaceholder(newMeal)} />);
    await screen.findByRole('button', { name: 'Zutat hinzufügen' });
    await within(banner()).findByRole('button', { name: LABEL });
    expect(await settledMenu(banner(), LABEL)).toEqual([{ ...asFood, disabled: true }]);
    m.unmount();
    route.params = { templateId: await startNewTraining(sessionDb) };
    const t = render(<TrainingEditorPage />);
    await screen.findByRole('button', { name: 'Aktivität hinzufügen' });
    const trainingNew = headControls();
    t.unmount();
    route.params = { id: await startNewFood(sessionDb, foodStart(null)) };
    render(<CustomFoodPage />);
    await findNameTitle();
    const foodNew = headControls();
    expect([trainingNew, foodNew]).toEqual([[], []]);
  });

  it('delete: at once with an undo toast in all three, nothing asked', async () => {
    for (const kind of ['meal', 'training', 'food'] as const) {
      const view = await editors[kind]();
      const menu = await openMenu(await screen.findByRole('banner'), LABEL);
      fireEvent.click(within(menu).getByText(/löschen$/));
      await waitFor(() => expect(toasts.undo).toHaveLength(1));
      expect(toasts.undo[0]!.message).toBe(`„${NAMES[kind]}“ gelöscht`);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      toasts.undo.length = 0;
      view.unmount();
    }
  });

  it('"Als Lebensmittel speichern" is an item of the meal editor\'s ⋯ and nowhere else; it asks the name', async () => {
    await editors.meal();
    const menu = await openMenu(await screen.findByRole('banner'), LABEL);
    expect(screen.queryByRole('button', { name: 'Als Lebensmittel speichern' })).toBeNull();
    fireEvent.click(within(menu).getByText('Als Lebensmittel speichern'));
    const dialog = await screen.findByRole('dialog', { name: 'Als Lebensmittel speichern' });
    await settle();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Als Lebensmittel speichern' })).toBe(dialog);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lebensmittel speichern' }));
    await waitFor(async () =>
      expect((await sessionDb.customFoods.toArray()).map((f) => f.name)).toContain('Overnight Oats'),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('the head pin acts at once, beside the draft', () => {
  for (const kind of ['meal', 'training', 'food'] as const) {
    it(`${kind}: with an edited draft the pin writes at once, no conflict, the form stays, "Verwerfen" keeps it`, async () => {
      await editors[kind]();
      await within(await screen.findByRole('banner')).findByRole('button', { name: LABEL });
      expect(await pinItemText()).toBe('Anpinnen');
      await renameTo(`${NAMES[kind]} neu`);
      await settle();
      const field = nameField();

      await tapPin();
      await waitFor(async () => expect(await pinned(kind)).toBe(true));
      await waitFor(async () => expect(await pinItemText()).toBe('Lösen'));
      await settle();
      expect(toasts.undo.map((t) => t.message)).toEqual([`„${NAMES[kind]}“ angepinnt`]);
      // The edit stays in the form (the same field, not mounted again) and in the device draft.
      expect(nameField()).toBe(field);
      expect(shownName()).toBe(`${NAMES[kind]} neu`);
      expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
      if (kind === 'meal')
        expect((await readMealDraft(sessionDb, ids.meal))!.name).toBe('Overnight Oats neu');
      if (kind === 'food') expect((await foodDrafts.read(sessionDb, ids.food))!.name).toBe('Magerquark neu');
      if (kind === 'training') {
        const draft = (await readTrainingDraft(sessionDb, ids.training))!;
        expect(draft.name).toBe('Beintag neu');
        expect(draft.baseUpdatedAt).toBe((await sessionDb.exerciseTemplates.get(ids.training))!.updatedAt);
      }

      // "Rückgängig" of the pin: the draft follows again, still no conflict.
      act(() => toasts.undo.at(-1)!.onUndo());
      await waitFor(async () => expect(await pinned(kind)).toBe(false));
      await settle();
      expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
      expect(shownName()).toBe(`${NAMES[kind]} neu`);

      // Pinned again, then left with "Verwerfen": the pin stays, the edit goes.
      await tapPin();
      await waitFor(async () => expect(await pinned(kind)).toBe(true));
      // The page shows the pin first: a render of it after the way out is held would open the leave
      // dialog over the open name dialog (under load it came that late).
      await waitFor(async () => expect(await pinItemText()).toBe('Lösen'));
      await settle();
      // Renamed while the router holds the way out: the rename's change shows the leave dialog.
      await openRename();
      blocker.status = 'blocked';
      await confirmName(`${NAMES[kind]} neuer`);
      fireEvent.click(await screen.findByRole('button', { name: 'Verwerfen' }));
      await settle();
      expect(await pinned(kind)).toBe(true);
      if (kind === 'meal') expect(await readMealDraft(sessionDb, ids.meal)).toBeNull();
      if (kind === 'training') expect(await readTrainingDraft(sessionDb, ids.training)).toBeNull();
      if (kind === 'food') expect(await foodDrafts.read(sessionDb, ids.food)).toBeNull();
    });
  }

  it('a training draft started before a pin on the list follows it too (no conflict on opening)', async () => {
    route.params = { templateId: ids.training };
    const view = render(<TrainingEditorPage />);
    await renameTo('Beintag 2');
    await settle();
    view.unmount();
    await setPinned(sessionDb, { kind: 'training', ref: ids.training, name: 'Beintag' }, true);
    render(<TrainingEditorPage />);
    await findNameTitle();
    await settle();
    expect(shownName()).toBe('Beintag 2');
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
  });

  it('training: without a draft the pin keeps the form mounted (the open activity stays open)', async () => {
    const id = await saveTraining(sessionDb, {
      name: 'Ganzkörper',
      items: [
        { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
        { typeKey: 'running', typeName: 'Laufen / Joggen', minutes: 20, intensity: 'light', note: null },
      ],
    });
    route.params = { templateId: id };
    render(<TrainingEditorPage />);
    const second = await screen.findByRole('button', { name: /^Laufen \/ Joggen/, expanded: false });
    fireEvent.click(second);
    await settle();
    const field = nameField();
    await tapPin();
    await waitFor(async () => expect((await sessionDb.exerciseTemplates.get(id))?.pinned).toBe(true));
    await settle();
    // The same form: the field is the same element and the second activity is still the open one.
    expect(nameField()).toBe(field);
    expect(screen.getByRole('button', { name: /^Laufen \/ Joggen/, expanded: true })).toBeTruthy();
    expect(await readTrainingDraft(sessionDb, id)).toBeNull();
    // An edit after the pin starts its draft on the pinned version: no conflict.
    await renameTo('Ganzkörper 2');
    await settle();
    expect((await readTrainingDraft(sessionDb, id))!.baseUpdatedAt).toBe(
      (await sessionDb.exerciseTemplates.get(id))!.updatedAt,
    );
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
    expect(shownName()).toBe('Ganzkörper 2');
  });

  it('a change from elsewhere still shows the conflict (only a pin is followed)', async () => {
    route.params = { templateId: ids.training };
    const view = render(<TrainingEditorPage />);
    await renameTo('Beintag 2');
    await settle();
    view.unmount();
    await patchRecord(sessionDb, 'exerciseTemplates', ids.training, { name: 'Beintag (Gerät B)' });
    render(<TrainingEditorPage />);
    expect(await screen.findByRole('button', { name: 'Neu laden' })).toBeTruthy();
  });
});
