import { uuidv7, type AiAnalysisResult, type Food, type Meal, type MealItem } from '@ft/shared';
import { closeMenu, headItem, itemDisabled } from './headMenu';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { logItems } from '@/db/entries';
import { readGroupDraft } from '@/db/groupDraft';
import { readMealDraft } from '@/db/mealDraft';
import { saveRecord } from '@/db/write';
import { ResultEditor } from '@/features/ai/ReviewStep';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { MealEditor } from '@/features/meals/MealEditor';
import { reinsertAt, useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';

// Removing an ingredient in the three editors (saved meal, diary group, AI review) works like removing
// an activity in the training editor: gone at once, „„…“ entfernt“ with "Rückgängig" puts it back at
// its place (`hooks/useRemoveWithUndo.ts`).

vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useSessionContext: () => ({ serverInfo: null }) }));
const params = { groupId: '' };
const searchParams = { date: '2026-12-18' };
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
  useParams: () => params,
  useSearch: () => searchParams,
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
  endpoints: { aiChoices: () => Promise.resolve(), aiHint: () => Promise.reject(new Error('offline')) },
}));
// The undo toasts: message and callback, newest last; dismissed toast ids.
const toasts: { message: unknown; onUndo: () => void }[] = [];
const dismissed: unknown[] = [];
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (message: unknown, onUndo: () => void) => {
      toasts.push({ message, onUndo });
      return toasts.length;
    },
    dismiss: (id: unknown) => dismissed.push(id),
  });
  return { notify: fn, ACTION_MS: 10_000 };
});

const item = (name: string, kcal: number): MealItem => ({
  foodId: `bls:${name}`,
  source: 'bls',
  name,
  brand: null,
  grams: 100,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 100,
  per100: { ENERCC: kcal },
  nutrients: { ENERCC: kcal },
});

let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`iru-${uuidv7()}`);
  toasts.length = 0;
  dismissed.length = 0;
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));
/** The ingredient names in the order of their trash buttons. */
const shown = () =>
  screen.getAllByRole('button', { name: / entfernen$/ }).map((b) => b.getAttribute('aria-label'));

describe('reinsertAt', () => {
  it('puts the part back at its index, at the end when the list got shorter', () => {
    expect(reinsertAt(['a', 'c'], 1, 'b')).toEqual(['a', 'b', 'c']);
    expect(reinsertAt(['a'], 3, 'b')).toEqual(['a', 'b']);
  });
});

describe('useRemoveWithUndo', () => {
  it('closes its toasts with the form, and a late undo writes nothing', () => {
    const put = vi.fn();
    const view = renderHook(() => useRemoveWithUndo(['a', 'b'], put));
    act(() => view.result.current.remove(0, 'a'));
    expect(put).toHaveBeenLastCalledWith(['b']);
    expect(toasts[0]!.message).toBe('„a“ entfernt');
    view.unmount();
    expect(dismissed).toEqual([1]);
    toasts[0]!.onUndo();
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('undo goes into the newest list, so edits after the removal stay', () => {
    let list = ['a', 'b', 'c'];
    const view = renderHook(() =>
      useRemoveWithUndo(list, (next) => {
        list = next;
      }),
    );
    act(() => view.result.current.remove(1, 'b'));
    list = ['a', 'c', 'd'];
    view.rerender();
    act(() => toasts[0]!.onUndo());
    expect(list).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('meal editor', () => {
  it('removes an ingredient with "Rückgängig", which puts it back at its place', async () => {
    const id = uuidv7();
    await saveRecord(sessionDb, 'meals', {
      id,
      name: 'Müsli',
      items: [item('Hafer', 370), item('Milch', 64), item('Apfel', 52)],
      photoId: null,
      cookedGrams: null,
    });
    const meal = (await sessionDb.meals.get(id)) as Meal;
    render(<MealEditor meal={meal} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Milch entfernen' }));
    await settle();
    expect(shown()).toEqual(['Hafer entfernen', 'Apfel entfernen']);
    expect(toasts.map((t) => t.message)).toEqual(['„Milch“ entfernt']);
    act(() => toasts[0]!.onUndo());
    await settle();
    expect(shown()).toEqual(['Hafer entfernen', 'Milch entfernen', 'Apfel entfernen']);
    expect((await readMealDraft(sessionDb, id))!.items.map((i) => i.name)).toEqual([
      'Hafer',
      'Milch',
      'Apfel',
    ]);
  });
});

describe('diary group editor', () => {
  it('removes an ingredient with "Rückgängig", which puts it back at its place', async () => {
    const [first] = await logItems(
      sessionDb,
      [item('Hafer', 370), item('Milch', 64), item('Apfel', 52)],
      { date: searchParams.date, meal: 0 },
      { groupName: 'Frühstück' },
    );
    params.groupId = (await sessionDb.foodEntries.get(first!))!.groupId!;
    render(<DiaryGroupPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hafer entfernen' }));
    await settle();
    expect(shown()).toEqual(['Milch entfernen', 'Apfel entfernen']);
    expect(toasts.map((t) => t.message)).toEqual(['„Hafer“ entfernt']);
    act(() => toasts[0]!.onUndo());
    await settle();
    expect(shown()).toEqual(['Hafer entfernen', 'Milch entfernen', 'Apfel entfernen']);
    expect((await readGroupDraft(sessionDb, params.groupId))!.items.map((i) => i.name)).toEqual([
      'Hafer',
      'Milch',
      'Apfel',
    ]);
  });
});

describe('AI review', () => {
  const food = (id: string, name: string, kcal: number): Food => ({
    id,
    source: 'bls',
    sourceId: id,
    name,
    nameEn: null,
    brand: null,
    group: null,
    unit: 'g',
    nutrients: { ENERCC: kcal },
    portions: [],
  });
  const nudeln = food('bls:N', 'Nudeln gekocht', 150);
  const sosse = food('bls:S', 'Tomatensoße', 40);
  const result: AiAnalysisResult = {
    analysisId: 'a1',
    dishName: 'Nudeln',
    items: [],
    notes: null,
    model: 'claude-opus-5-5',
    usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
  };

  it('removes an ingredient with "Rückgängig", which puts the row back at its place', async () => {
    const base: AiQueueItem = {
      createdAt: 1,
      date: searchParams.date,
      meal: 1,
      text: '',
      status: 'done',
      result,
      draft: {
        meal: 1,
        mealName: 'Nudeln',
        rows: [
          {
            key: 'ai-0',
            name: 'Nudeln',
            grams: 200,
            confidence: 'high',
            candidates: [nudeln],
            foodId: 'bls:N',
          },
          { key: 'ai-1', name: 'Soße', grams: 100, confidence: 'high', candidates: [sosse], foodId: 'bls:S' },
        ],
      },
    };
    const localId = (await sessionDb.aiQueue.add(base)) as number;
    render(<ResultEditor item={{ ...base, localId }} busy={false} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nudeln entfernen' }));
    await settle();
    expect(shown()).toEqual(['Soße entfernen']);
    expect(toasts.map((t) => t.message)).toEqual(['„Nudeln“ entfernt']);
    await waitFor(async () =>
      expect((await sessionDb.aiQueue.get(localId))!.draft!.rows.map((r) => r.key)).toEqual(['ai-1']),
    );
    act(() => toasts[0]!.onUndo());
    await settle();
    expect(shown()).toEqual(['Nudeln entfernen', 'Soße entfernen']);
    expect((await sessionDb.aiQueue.get(localId))!.draft!.rows.map((r) => r.key)).toEqual(['ai-0', 'ai-1']);
  });
  it('the last row can go too: the list is empty, no "Kein Essen erkannt", "Meal eintragen" waits', async () => {
    // The analysis found the dish (unlike the fixture above): the empty list is the person's doing.
    const found = {
      ...result,
      items: [{ name: 'Nudeln', grams: 200, confidence: 'high', candidates: [{ food: nudeln, score: 1 }] }],
    } as unknown as AiAnalysisResult;
    const base: AiQueueItem = {
      createdAt: 1,
      date: searchParams.date,
      meal: 1,
      text: '',
      status: 'done',
      result: found,
      draft: {
        meal: 1,
        mealName: 'Nudeln',
        rows: [
          {
            key: 'ai-0',
            name: 'Nudeln',
            grams: 200,
            confidence: 'high',
            candidates: [nudeln],
            foodId: 'bls:N',
          },
        ],
      },
    };
    const localId = (await sessionDb.aiQueue.add(base)) as number;
    const view = render(<ResultEditor item={{ ...base, localId }} busy={false} onClose={() => {}} />);
    const trash = (await screen.findByRole('button', { name: 'Nudeln entfernen' })) as HTMLButtonElement;
    expect(trash.disabled).toBe(false);
    const logButton = () => screen.getByRole('button', { name: 'Eintragen' }) as HTMLButtonElement;
    expect(logButton().disabled).toBe(false);
    expect(screen.getByText('Summe')).toBeTruthy();

    fireEvent.click(trash);
    await settle();
    expect(screen.queryAllByRole('button', { name: / entfernen$/ })).toEqual([]);
    expect(toasts.map((t) => t.message)).toEqual(['„Nudeln“ entfernt']);
    expect(screen.queryByText('Kein Essen erkannt')).toBeNull();
    expect(screen.getByRole('button', { name: 'Zutat hinzufügen' })).toBeTruthy();
    expect(screen.queryByText('Summe')).toBeNull();
    expect(logButton().disabled).toBe(true);
    expect(itemDisabled(await headItem('Als Meal speichern'))).toBe(true);
    await closeMenu();
    await waitFor(async () => expect((await sessionDb.aiQueue.get(localId))!.draft!.rows).toEqual([]));

    // A stored draft without rows opens the same way.
    view.unmount();
    render(<ResultEditor item={(await sessionDb.aiQueue.get(localId))!} busy={false} onClose={() => {}} />);
    await screen.findByRole('button', { name: 'Zutat hinzufügen' });
    expect(screen.queryByText('Kein Essen erkannt')).toBeNull();
    expect(logButton().disabled).toBe(true);
  });

  it('"Kein Essen erkannt" stays the empty state of an analysis that found nothing', async () => {
    const base: AiQueueItem = {
      createdAt: 1,
      date: searchParams.date,
      meal: 1,
      text: '',
      status: 'done',
      result,
      draft: { meal: 1, mealName: 'Foto-Meal', rows: [] },
    };
    const localId = (await sessionDb.aiQueue.add(base)) as number;
    render(<ResultEditor item={{ ...base, localId }} busy={false} onClose={() => {}} />);
    expect(await screen.findByText('Kein Essen erkannt')).toBeTruthy();
  });
});
