import { pinId, uuidv7, type CustomFood } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { newMealPlaceholder, readMealDraft, startNewMeal } from '@/db/mealDraft';
import { setPinned } from '@/db/pins';
import { readTrainingDraft, startNewTraining } from '@/db/trainingDraft';
import { patchRecord, saveRecord } from '@/db/write';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { MealEditor } from '@/features/meals/MealEditor';

/**
 * Twins (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`, D and G): the heads of the three editors of
 * what the searches pin, the meal editor, the training editor and the own food editor, are one head:
 * [pin] [trash] for a stored record, nothing for a new one. The pin acts at once with the toast of every
 * pin (never through the draft or "Speichern"), so "Verwerfen" keeps it; an open draft of a saved training
 * follows the pin (its record changes), so no `ConflictBanner` appears and the form stays mounted. "Als
 * Lebensmittel speichern" is a worded button at the foot of the meal editor's "Rezept" card.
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

/** The head's controls after the back arrow, as kinds, and their classes. */
function head() {
  const controls = within(screen.getByRole('banner'))
    .queryAllByRole('button')
    .filter((b) => b.getAttribute('aria-label') !== 'Zurück');
  return {
    kinds: controls.map((b) => {
      const label = b.getAttribute('aria-label') ?? '';
      if (label === 'Anpinnen') return 'pin';
      if (label.endsWith('löschen')) return 'trash';
      return label;
    }),
    classes: controls.map((b) => b.className),
  };
}

const nameField = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));

/** Whether the thing an editor shows is pinned, read from the tables. */
async function pinned(kind: keyof typeof editors): Promise<boolean> {
  if (kind === 'training') return (await sessionDb.exerciseTemplates.get(ids.training))?.pinned === true;
  const ref = kind === 'meal' ? ids.meal : ids.food;
  const pin = await sessionDb.pins.get(pinId(kind, ref));
  return !!pin && !pin.deleted;
}

describe('the heads of the three editors are one head', () => {
  it('a stored record: [pin] [trash], the same buttons; a new one: nothing', async () => {
    const heads: Record<string, ReturnType<typeof head>> = {};
    for (const kind of ['meal', 'training', 'food'] as const) {
      const view = await editors[kind]();
      await within(await screen.findByRole('banner')).findByRole('button', { name: 'Anpinnen' });
      heads[kind] = head();
      view.unmount();
    }
    for (const kind of ['meal', 'training', 'food'])
      expect({ kind, kinds: heads[kind]!.kinds }).toEqual({ kind, kinds: ['pin', 'trash'] });
    expect(heads.training!.classes).toEqual(heads.meal!.classes);
    expect(heads.food!.classes).toEqual(heads.meal!.classes);

    const newMeal = await startNewMeal(sessionDb);
    const m = render(<MealEditor meal={newMealPlaceholder(newMeal)} />);
    await screen.findByRole('button', { name: 'Zutat hinzufügen' });
    const mealNew = head().kinds;
    m.unmount();
    route.params = { templateId: await startNewTraining(sessionDb) };
    const t = render(<TrainingEditorPage />);
    await screen.findByRole('button', { name: 'Aktivität hinzufügen' });
    const trainingNew = head().kinds;
    t.unmount();
    route.params = { id: 'new' };
    render(<CustomFoodPage />);
    await screen.findByRole('textbox', { name: 'Name' });
    const foodNew = head().kinds;
    expect([mealNew, trainingNew, foodNew]).toEqual([[], [], []]);
  });

  it('"Als Lebensmittel speichern" is a worded button at the foot of "Rezept", not in the head', async () => {
    await editors.meal();
    const recipe = (await screen.findByRole('heading', { name: 'Rezept' })).closest('section')!;
    const button = within(recipe).getByRole('button', { name: 'Als Lebensmittel speichern' });
    expect(button.textContent).toBe('Als Lebensmittel speichern');
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: /Lebensmittel/ })).toBeNull();
  });
});

describe('the head pin acts at once, beside the draft', () => {
  for (const kind of ['meal', 'training', 'food'] as const) {
    it(`${kind}: with an edited draft the pin writes at once, no conflict, the form stays, "Verwerfen" keeps it`, async () => {
      await editors[kind]();
      const pin = await within(await screen.findByRole('banner')).findByRole('button', { name: 'Anpinnen' });
      expect(pin.getAttribute('aria-pressed')).toBe('false');
      fireEvent.change(nameField(), { target: { value: `${NAMES[kind]} neu` } });
      await settle();
      const field = nameField();

      fireEvent.click(pin);
      await waitFor(async () => expect(await pinned(kind)).toBe(true));
      await waitFor(() =>
        expect(
          within(screen.getByRole('banner'))
            .getByRole('button', { name: 'Anpinnen' })
            .getAttribute('aria-pressed'),
        ).toBe('true'),
      );
      await settle();
      expect(toasts.undo.map((t) => t.message)).toEqual([`„${NAMES[kind]}“ angepinnt`]);
      // The edit stays in the form (the same field, not mounted again) and in the device draft.
      expect(nameField()).toBe(field);
      expect(nameField().value).toBe(`${NAMES[kind]} neu`);
      expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
      if (kind === 'meal')
        expect((await readMealDraft(sessionDb, ids.meal))!.name).toBe('Overnight Oats neu');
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
      expect(nameField().value).toBe(`${NAMES[kind]} neu`);

      // Pinned again, then left with "Verwerfen": the pin stays, the edit goes.
      fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Anpinnen' }));
      await waitFor(async () => expect(await pinned(kind)).toBe(true));
      blocker.status = 'blocked';
      fireEvent.change(nameField(), { target: { value: `${NAMES[kind]} neuer` } });
      fireEvent.click(await screen.findByRole('button', { name: 'Verwerfen' }));
      await settle();
      expect(await pinned(kind)).toBe(true);
      if (kind === 'meal') expect(await readMealDraft(sessionDb, ids.meal)).toBeNull();
      if (kind === 'training') expect(await readTrainingDraft(sessionDb, ids.training)).toBeNull();
    });
  }

  it('a training draft started before a pin on the list follows it too (no conflict on opening)', async () => {
    route.params = { templateId: ids.training };
    const view = render(<TrainingEditorPage />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), {
      target: { value: 'Beintag 2' },
    });
    await settle();
    view.unmount();
    await setPinned(sessionDb, { kind: 'training', ref: ids.training, name: 'Beintag' }, true);
    render(<TrainingEditorPage />);
    await screen.findByRole('textbox', { name: 'Name' });
    await settle();
    expect(nameField().value).toBe('Beintag 2');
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
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Anpinnen' }));
    await waitFor(async () => expect((await sessionDb.exerciseTemplates.get(id))?.pinned).toBe(true));
    await settle();
    // The same form: the field is the same element and the second activity is still the open one.
    expect(nameField()).toBe(field);
    expect(screen.getByRole('button', { name: /^Laufen \/ Joggen/, expanded: true })).toBeTruthy();
    expect(await readTrainingDraft(sessionDb, id)).toBeNull();
    // An edit after the pin starts its draft on the pinned version: no conflict.
    fireEvent.change(nameField(), { target: { value: 'Ganzkörper 2' } });
    await settle();
    expect((await readTrainingDraft(sessionDb, id))!.baseUpdatedAt).toBe(
      (await sessionDb.exerciseTemplates.get(id))!.updatedAt,
    );
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
    expect(nameField().value).toBe('Ganzkörper 2');
  });

  it('a change from elsewhere still shows the conflict (only a pin is followed)', async () => {
    route.params = { templateId: ids.training };
    const view = render(<TrainingEditorPage />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), {
      target: { value: 'Beintag 2' },
    });
    await settle();
    view.unmount();
    await patchRecord(sessionDb, 'exerciseTemplates', ids.training, { name: 'Beintag (Gerät B)' });
    render(<TrainingEditorPage />);
    expect(await screen.findByRole('button', { name: 'Neu laden' })).toBeTruthy();
  });
});
