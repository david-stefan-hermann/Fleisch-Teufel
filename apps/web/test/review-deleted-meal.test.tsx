import { uuidv7, type AiAnalysisResult, type Food, type MealItem } from '@ft/shared';
import { headItem } from './headMenu';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { saveRecord } from '@/db/write';
import { ResultEditor } from '@/features/ai/ReviewStep';

vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useSessionContext: () => ({ serverInfo: null }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
  useBlocker: () => ({ status: 'idle' }),
}));
vi.mock('@/lib/logFlow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/logFlow')>()),
  useReturnToDiary: () => async () => {},
}));
vi.mock('@/features/ai/useAiImage', () => ({ useAiImages: () => [] }));
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  endpoints: { aiChoices: () => Promise.resolve() },
}));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, { success: () => 0, error: () => 0, undo: () => 0, dismiss: () => {} });
  return { notify: fn, ACTION_MS: 10_000 };
});

const food: Food = {
  id: 'bls:N',
  source: 'bls',
  sourceId: 'bls:N',
  name: 'Nudeln gekocht',
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { ENERCC: 150 },
  portions: [],
};
const oldItem: MealItem = {
  foodId: 'bls:H',
  source: 'bls',
  name: 'Hafer',
  brand: null,
  grams: 100,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 100,
  per100: { ENERCC: 370 },
  nutrients: { ENERCC: 370 },
};
const result: AiAnalysisResult = {
  analysisId: 'a1',
  dishName: 'Nudeln',
  items: [
    {
      name: 'Nudeln',
      grams: 200,
      confidence: 'high',
      preparation: null,
      packaged: false,
      searchTerms: [],
      candidates: [{ food, score: 1 }],
    },
  ],
  notes: null,
  model: 'claude-opus-5-5',
  usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
};

let sessionDb: UserDb;
let item: AiQueueItem;
beforeEach(async () => {
  sessionDb = new UserDb(`rdm-${uuidv7()}`);
  await saveRecord(sessionDb, 'meals', {
    id: 'm1',
    name: 'Nudeln',
    items: [oldItem],
    photoId: null,
    cookedGrams: null,
  });
  const base: AiQueueItem = {
    createdAt: 1,
    date: '2026-12-18',
    meal: 1,
    text: '',
    status: 'done',
    result,
    draft: {
      meal: 1,
      mealName: 'Nudeln',
      savedMealId: 'm1',
      rows: [
        { key: 'ai-0', name: 'Nudeln', grams: 200, confidence: 'high', candidates: [food], foodId: 'bls:N' },
      ],
    },
  };
  const localId = (await sessionDb.aiQueue.add(base)) as number;
  item = { ...base, localId };
});
afterEach(() => cleanup());

const deleteMeal = () =>
  act(async () => {
    await sessionDb.meals.update('m1', { deleted: true });
  });

describe('AI review with a saved meal deleted on another device', () => {
  it('offers only a new meal and leaves the deleted one alone', async () => {
    await deleteMeal();
    render(<ResultEditor item={item} busy={false} onClose={() => {}} />);
    fireEvent.click(await headItem('Als Meal speichern'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText(/aktualisieren/)).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Meal speichern' }));
    await waitFor(async () => expect(await sessionDb.meals.count()).toBe(2));
    const m1 = await sessionDb.meals.get('m1');
    expect(m1).toMatchObject({ deleted: true, items: [{ name: 'Hafer' }] });
    const fresh = (await sessionDb.meals.toArray()).find((m) => m.id !== 'm1');
    expect(fresh).toMatchObject({ deleted: false, name: 'Nudeln', items: [{ name: 'Nudeln gekocht' }] });
  });

  it('"aktualisieren" chosen before the deletion arrived saves a new meal instead', async () => {
    // A total close to the review's: the update asks nothing.
    await sessionDb.meals.update('m1', { items: [{ ...oldItem, grams: 200 }] });
    render(<ResultEditor item={item} busy={false} onClose={() => {}} />);
    const update = await headItem(/aktualisieren$/);
    // The deletion is stored, the open menu has not heard of it yet: the tap acts on a fresh read.
    await sessionDb.meals.update('m1', { deleted: true });
    fireEvent.click(update);
    await waitFor(async () => expect(await sessionDb.meals.count()).toBe(2));
    expect(await sessionDb.meals.get('m1')).toMatchObject({ deleted: true, items: [{ name: 'Hafer' }] });
  });

  it('"Meal eintragen" logs a named group and does not revive the meal', async () => {
    await deleteMeal();
    render(<ResultEditor item={item} busy={false} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Eintragen' }));
    await waitFor(async () => expect(await sessionDb.foodEntries.count()).toBe(1));
    const [entry] = await sessionDb.foodEntries.toArray();
    expect(entry).toMatchObject({ mealId: null, groupName: 'Nudeln' });
    expect(await sessionDb.meals.get('m1')).toMatchObject({ deleted: true, items: [{ name: 'Hafer' }] });
  });
});

describe('AI review updating its saved meal with a strongly changed total', () => {
  it('asks first, as the diary group page does', async () => {
    render(<ResultEditor item={item} busy={false} onClose={() => {}} />);
    fireEvent.click(await headItem(/aktualisieren$/));
    const question = await screen.findByRole('dialog', { name: '„Nudeln“ aktualisieren?' });
    expect(question.textContent).toMatch(/von 100\sg auf 200\sg/);
    expect(await sessionDb.meals.get('m1')).toMatchObject({ items: [{ name: 'Hafer' }] });
    fireEvent.click(within(question).getByRole('button', { name: 'Aktualisieren' }));
    await waitFor(async () =>
      expect(await sessionDb.meals.get('m1')).toMatchObject({ items: [{ name: 'Nudeln gekocht' }] }),
    );
  });
});
