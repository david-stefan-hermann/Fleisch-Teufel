import { uuidv7, type MealItem, type TrainingItem } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { draftStore, type DraftStore, type EditorDraftBase } from '@/db/editorDraft';
import { saveTraining } from '@/db/entries';
import { foodDrafts, startNewFood } from '@/db/foodDraft';
import { mealDrafts, startNewMeal } from '@/db/mealDraft';
import { startNewTraining, trainingDrafts } from '@/db/trainingDraft';
import { patchRecord, saveRecord } from '@/db/write';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { foodStart } from '@/features/foods/customFoodForm';
import { MealPage } from '@/features/meals/MealPage';
import { findNameTitle, renameTo, shownName } from './rename';

/**
 * Twins: the editors of saved things keep their unsaved changes the same way (`db/editorDraft.ts`,
 * `hooks/useEditorDraft.ts`, `hooks/useDraftLeave.ts`): a device draft that survives a reload, one leave
 * rule, one conflict rule. What only one editor has (the training's pin, its open duration; the own food's
 * portions, its entry route) is in `editor-heads-twin`, `training-editor-discard` and `food-draft`. The own food
 * has no search that adds a part, so every way out of it is leaving.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
type Next = { pathname: string; search: Record<string, unknown> };
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  blocker: { status: 'idle' as 'idle' | 'blocked', reset: vi.fn(), proceed: vi.fn() },
  shouldBlock: null as null | ((to: { next: Next }) => boolean),
  history: { length: 1, back: vi.fn(), go: vi.fn() },
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => vi.fn(),
  useParams: () => route.params,
  useSearch: () => ({}),
  useRouter: () => ({ history: route.history }),
  useBlocker: ({ shouldBlockFn }: { shouldBlockFn: typeof route.shouldBlock }) => {
    route.shouldBlock = shouldBlockFn;
    return route.blocker;
  },
}));
vi.mock('@/components/NotFoundPage', () => ({ NotFoundPage: () => <p>nicht gefunden</p> }));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => 'off' }));

const oats: MealItem = {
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
};
const squats: TrainingItem = {
  typeKey: 'strength',
  typeName: 'Krafttraining',
  minutes: 30,
  intensity: 'moderate',
  note: null,
};

const quark = {
  brand: null,
  barcode: null,
  unit: 'g' as const,
  nutrients: { ENERCC: 67 },
  portions: [{ label: 'Becher', grams: 250 }],
};

let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`editor-draft-${uuidv7()}`);
  route.blocker.status = 'idle';
  route.shouldBlock = null;
  vi.clearAllMocks();
});
afterEach(() => cleanup());

interface Kind {
  drafts: DraftStore<EditorDraftBase & { name: string }>;
  page: () => ReactNode;
  params: (id: string) => Record<string, string>;
  save: (name: string) => Promise<string>;
  startNew: (pastedName?: string) => Promise<string>;
  record: (id: string) => Promise<{ name: string; updatedAt: number } | undefined>;
  rename: (id: string, name: string) => Promise<unknown>;
  search?: (id: string) => Next;
}
const kinds: Record<'meal' | 'training' | 'food', Kind> = {
  meal: {
    drafts: mealDrafts as unknown as Kind['drafts'],
    page: () => <MealPage />,
    params: (mealId) => ({ mealId }),
    save: async (name) => {
      const id = uuidv7();
      await saveRecord(sessionDb, 'meals', { id, name, items: [oats], photoId: null, cookedGrams: null });
      return id;
    },
    startNew: (name) => startNewMeal(sessionDb, name ? { name, items: [oats], photoId: null } : undefined),
    record: (id) => sessionDb.meals.get(id),
    rename: (id, name) => patchRecord(sessionDb, 'meals', id, { name }),
    search: (id) => ({ pathname: '/add', search: { into: `meal:${id}` } }),
  },
  training: {
    drafts: trainingDrafts as unknown as Kind['drafts'],
    page: () => <TrainingEditorPage />,
    params: (templateId) => ({ templateId }),
    save: (name) => saveTraining(sessionDb, { name, items: [squats] }),
    startNew: (name) =>
      startNewTraining(sessionDb, name ? { name, items: [squats], photoId: null } : undefined),
    record: (id) => sessionDb.exerciseTemplates.get(id),
    rename: (id, name) => patchRecord(sessionDb, 'exerciseTemplates', id, { name }),
    search: (id) => ({ pathname: '/sport/running', search: { into: `training:${id}` } }),
  },
  food: {
    drafts: foodDrafts as unknown as Kind['drafts'],
    page: () => <CustomFoodPage />,
    params: (id) => ({ id }),
    save: async (name) => {
      const id = uuidv7();
      await saveRecord(sessionDb, 'customFoods', { id, ...quark, name });
      return id;
    },
    startNew: (name) => startNewFood(sessionDb, foodStart(name ? { ...quark, name } : null), name),
    record: (id) => sessionDb.customFoods.get(id),
    rename: (id, name) => patchRecord(sessionDb, 'customFoods', id, { name }),
  },
};

const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
const HOME: Next = { pathname: '/', search: {} };
const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Speichern' });

for (const [name, kind] of Object.entries(kinds))
  describe(`the draft of the ${name} editor`, () => {
    const open = async (id: string) => {
      route.params = kind.params(id);
      const view = render(kind.page());
      await findNameTitle();
      return view;
    };

    it('a change survives a reload, the record waits for "Speichern", which drops the draft', async () => {
      const id = await kind.save('Alt');
      const view = await open(id);
      expect(saveButton().disabled).toBe(true);
      await renameTo('Neu');
      await settle();
      view.unmount();
      expect((await kind.record(id))!.name).toBe('Alt');
      await open(id);
      expect(await shownName()).toBe('Neu');
      fireEvent.click(saveButton());
      await waitFor(async () => expect((await kind.record(id))!.name).toBe('Neu'));
      await waitFor(async () => expect(await kind.drafts.read(sessionDb, id)).toBeNull());
    });

    it('leaving asks only with a change; the way through its own search never asks', async () => {
      const id = await kind.save('Alt');
      await open(id);
      expect(route.shouldBlock!({ next: HOME })).toBe(false);
      await renameTo('Neu');
      await settle();
      expect(route.shouldBlock!({ next: HOME })).toBe(true);
      if (!kind.search) return;
      expect(route.shouldBlock!({ next: kind.search(id) })).toBe(false);
      expect(route.shouldBlock!({ next: kind.search('other') })).toBe(true);
    });

    it('an untouched new one leaves without a question and leaves nothing behind', async () => {
      for (const pasted of [undefined, 'Kopie']) {
        const id = await kind.startNew(pasted);
        const view = await open(id);
        if (kind.search) expect(route.shouldBlock!({ next: kind.search(id) })).toBe(false);
        await settle();
        expect(await kind.drafts.read(sessionDb, id)).not.toBeNull();
        expect(route.shouldBlock!({ next: HOME })).toBe(false);
        await waitFor(async () => expect(await kind.drafts.read(sessionDb, id)).toBeNull());
        view.unmount();
      }
    });

    it('a pasted new one saves at once and counts changes from its start', async () => {
      const id = await kind.startNew('Kopie');
      await open(id);
      await renameTo('Kopie 2');
      await settle();
      expect(route.shouldBlock!({ next: HOME })).toBe(true);
      await renameTo('Kopie');
      await settle();
      expect(route.shouldBlock!({ next: HOME })).toBe(false);
      cleanup();
      const again = await kind.startNew('Kopie');
      await open(again);
      fireEvent.click(saveButton());
      await waitFor(async () => expect((await kind.record(again))?.name).toBe('Kopie'));
    });

    it('"Verwerfen" drops the draft, "Speichern" of the dialog writes it, both go on', async () => {
      for (const word of ['Verwerfen', 'Speichern']) {
        const id = await kind.save('Alt');
        const view = await open(id);
        await renameTo('Neu');
        await settle();
        route.blocker.status = 'blocked';
        view.rerender(kind.page());
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: word }));
        await waitFor(() => expect(route.blocker.proceed).toHaveBeenCalledTimes(1));
        expect(await kind.drafts.read(sessionDb, id)).toBeNull();
        expect((await kind.record(id))!.name).toBe(word === 'Speichern' ? 'Neu' : 'Alt');
        view.unmount();
        route.blocker.status = 'idle';
        route.blocker.proceed.mockClear();
      }
    });

    it('changed elsewhere: a draft with changes asks, "Neu laden" and "Meine Änderungen behalten"', async () => {
      const id = await kind.save('Alt');
      await open(id);
      await renameTo('Meins');
      await settle();
      await act(() => kind.rename(id, 'Gerät B'));
      fireEvent.click(await screen.findByRole('button', { name: 'Meine Änderungen behalten' }));
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull());
      expect(await shownName()).toBe('Meins');
      expect((await kind.drafts.read(sessionDb, id))!.baseUpdatedAt).toBe((await kind.record(id))!.updatedAt);

      await act(() => kind.rename(id, 'Gerät C'));
      fireEvent.click(await screen.findByRole('button', { name: 'Neu laden' }));
      await waitFor(async () => expect(await shownName()).toBe('Gerät C'));
      expect(await kind.drafts.read(sessionDb, id)).toBeNull();
    });

    it('changed elsewhere: a draft without changes is dropped without a word', async () => {
      const id = await kind.save('Alt');
      const view = await open(id);
      await renameTo('Meins');
      await renameTo('Alt');
      await settle();
      view.unmount();
      expect(await kind.drafts.read(sessionDb, id)).not.toBeNull();
      // The same content under a newer version (a write that changed nothing the draft differs in).
      await kind.rename(id, 'Alt');
      await open(id);
      await waitFor(async () => expect(await kind.drafts.read(sessionDb, id)).toBeNull());
      expect(await shownName()).toBe('Alt');
      expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
    });
  });

describe('drafts already on a device', () => {
  it('open as they were written before the shared store (same keys, same shape)', async () => {
    const mealId = await kinds.meal.save('Alt');
    const templateId = await kinds.training.save('Alt');
    const photo = { bytes: new Uint8Array([1, 2]).buffer, type: 'image/png', at: 5 };
    await sessionDb.kv.bulkPut([
      // Before recipe mode and conflicts: no `cookedGrams`, no `baseUpdatedAt`.
      { key: `mealDraft:${mealId}`, value: { mealId, name: 'Meal alt', items: [oats], photo: 'pending' } },
      { key: `mealDraftPhoto:${mealId}`, value: photo },
      // With the editor's pin switch, before trainings had photos.
      {
        key: `trainingDraft:${templateId}`,
        value: { templateId, name: 'Training alt', items: [squats], pinned: true },
      },
      { key: `trainingDraftPhoto:${templateId}`, value: photo },
    ]);
    expect(await mealDrafts.readPhoto(sessionDb, mealId)).toMatchObject({ type: 'image/png', at: 5 });
    expect(await trainingDrafts.readPhoto(sessionDb, templateId)).toMatchObject({ at: 5 });
    expect(await trainingDrafts.read(sessionDb, templateId)).toEqual({
      templateId,
      name: 'Training alt',
      items: [squats],
      photo: 'keep',
    });
    route.params = { mealId };
    const view = render(<MealPage />);
    expect(await shownName()).toBe('Meal alt');
    view.unmount();
    route.params = { templateId };
    render(<TrainingEditorPage />);
    expect(await shownName()).toBe('Training alt');
  });
});

describe('draftStore', () => {
  it('two kinds of draft over the same record never meet', async () => {
    interface LogDraft extends EditorDraftBase {
      mealId: string;
      date: string;
      name: string;
    }
    const logs = draftStore<LogDraft>({ name: 'testLogDraft', slotOf: (d) => `${d.mealId}:${d.date}` });
    const mealId = await kinds.meal.save('Bowl');
    await mealDrafts.write(sessionDb, { mealId, name: 'Editor', items: [oats], photo: 'keep' });
    const base: LogDraft = { mealId, date: '2026-12-28', name: 'Bowl' };
    await logs.patch(sessionDb, base, { name: 'Heute' });
    expect((await logs.read(sessionDb, `${mealId}:2026-12-28`))!.name).toBe('Heute');
    await logs.clear(sessionDb, `${mealId}:2026-12-28`);
    expect((await mealDrafts.read(sessionDb, mealId))!.name).toBe('Editor');
  });
});
