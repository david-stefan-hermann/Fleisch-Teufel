import { uuidv7, type AiAnalysisResult, type MealItem } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentDraft, draftChoices } from '@/db/aiDraft';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { visitSlot } from '@/db/editorDraft';
import { readGroupDraft } from '@/db/groupDraft';
import { readMealDraft } from '@/db/mealDraft';
import { mealLogDrafts, mealLogStart } from '@/db/mealLogDraft';
import { deleteRecord, saveRecord } from '@/db/write';
import { AddFoodPage } from '@/features/foods/AddFoodPage';
import { OfflineError, TimeoutError } from '@/lib/api';
import { today } from '@/lib/day';
import { readLogVisit, writeLogVisit } from '@/lib/logVisit';

/**
 * "Foto aufnehmen" on `/add`: with a target that takes a food (`into`) one analysis of new photos adds what it
 * found below the ingredients of the target's draft. It never replaces, never lands twice or in another draft,
 * and only the person repeats it.
 */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
vi.mock('@/components/cameraWarmup', () => ({ warmUpCamera: () => {} }));
const ai = vi.hoisted(() => ({ status: 'on' }));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => ai.status }));
const analyze = vi.hoisted(() => vi.fn());
vi.mock('@/features/ai/queue', () => ({ analyzePhotos: analyze }));
const toasts = vi.hoisted(() => ({ error: [] as string[], success: [] as string[] }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(() => 0, {
    success: (m: string) => toasts.success.push(m),
    error: (m: string) => toasts.error.push(m),
    undo: () => 0,
    dismiss: () => {},
  }),
  notifyCopied: () => 0,
  ACTION_MS: 10_000,
}));
// The camera sheet as a stub: hands over the same photo or another one.
const PHOTO = new Blob(['a'], { type: 'image/jpeg' });
const OTHER = new Blob(['b'], { type: 'image/jpeg' });
vi.mock('@/components/PhotoCaptureSheet', () => ({
  PhotoCaptureSheet: (p: {
    title: string;
    closeLabel: string;
    onSubmit: (b: Blob[]) => void;
    onClose: () => void;
  }) => (
    <div role="dialog" aria-label={p.title}>
      <button type="button" onClick={() => p.onSubmit([PHOTO])}>
        Analysieren
      </button>
      <button type="button" onClick={() => p.onSubmit([OTHER])}>
        Anderes Foto
      </button>
      <button type="button" onClick={p.onClose}>
        {p.closeLabel}
      </button>
    </div>
  ),
}));

const item = (name: string): MealItem => ({
  foodId: `bls:${name}`,
  source: 'bls',
  name,
  brand: null,
  grams: 100,
  portionLabel: '100 g',
  portionGrams: 100,
  quantity: 1,
  per100: { ENERCC: 100 },
  nutrients: { ENERCC: 100 },
});
const found = (name: string, grams: number) => ({
  name,
  grams,
  confidence: 'high' as const,
  preparation: null,
  packaged: false,
  searchTerms: [],
  candidates: ['', ' roh'].map((s) => ({
    score: 1,
    food: {
      id: `bls:${name}${s}`,
      source: 'bls' as const,
      sourceId: name,
      name: `${name}${s}`,
      nameEn: null,
      brand: null,
      group: null,
      unit: 'g' as const,
      nutrients: { ENERCC: 120 },
      portions: [],
    },
  })),
});
const RESULT: AiAnalysisResult = {
  analysisId: 'an-2',
  dishName: 'Curry',
  items: [found('Linsen', 150), found('Reis', 80)],
  notes: null,
  model: 'claude',
  usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.01 },
};

const DAY = today();
/** Every target with one ingredient ("Alt"); how its draft reads. */
const targets = {
  'meal:m1': async () => {
    const d = await readMealDraft(db, 'm1');
    return d && { name: d.name, photo: d.photo, items: d.items.map((i) => [i.name, i.grams]) };
  },
  'log:m1:v1': async () => {
    const d = await mealLogDrafts.read(db, visitSlot('m1', 'v1'));
    return d && { name: d.name, photo: d.photo, items: d.items.map((i) => [i.name, i.grams]) };
  },
  'group:g1': async () => {
    const d = await readGroupDraft(db, 'g1');
    return d && { name: d.name, analysis: d.aiAnalysisId, items: d.items.map((i) => [i.name, i.grams]) };
  },
  'ai:1': async () => {
    const d = (await db.aiQueue.get(1))?.draft;
    return (
      d && {
        name: d.mealName,
        items: d.rows.map((r) => [r.candidates.find((c) => c.id === r.foodId)?.name, r.grams]),
      }
    );
  },
};
type Target = keyof typeof targets;

beforeEach(async () => {
  db = new UserDb(`photo-button-${uuidv7()}`);
  ai.status = 'on';
  analyze.mockReset();
  toasts.error.length = 0;
  toasts.success.length = 0;
  sessionStorage.clear();
  await saveRecord(db, 'meals', {
    id: 'm1',
    name: 'Bowl',
    items: [item('Alt')],
    photoId: null,
    cookedGrams: null,
  });
  await saveRecord(db, 'foodEntries', {
    ...item('Alt'),
    id: 'e1',
    date: DAY,
    meal: 1,
    loggedAt: 1,
    mealId: null,
    aiAnalysisId: null,
    groupId: 'g1',
    groupName: 'Teller',
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
  } as never);
  await db.aiQueue.put({
    localId: 1,
    date: DAY,
    meal: 1,
    text: '',
    status: 'done',
    createdAt: 1,
    result: { ...RESULT, analysisId: 'an-1', dishName: 'Teller', items: [found('Alt', 100)] },
  } as AiQueueItem);
});
afterEach(() => cleanup());

function open(into?: string) {
  const root = createRootRoute();
  const authed = createRoute({ getParentRoute: () => root, id: 'authed' });
  const page = (path: string, component?: () => React.ReactNode) =>
    createRoute({
      getParentRoute: () => authed,
      path,
      validateSearch: (s: Record<string, unknown>) => s,
      component: component ?? (() => null),
    });
  const history = createMemoryHistory({
    initialEntries: [`/add?date=${DAY}&meal=1${into ? `&into=${encodeURIComponent(into)}` : ''}`],
  });
  const router = createRouter({
    routeTree: root.addChildren([
      authed.addChildren([
        page('/add', AddFoodPage),
        page('/meals/$mealId'),
        page('/diary-group/$groupId'),
        page('/photo'),
        page('/more'),
      ]),
    ]),
    history,
  });
  render(
    <StrictMode>
      <RouterProvider router={router as never} />
    </StrictMode>,
  );
  return router;
}
const button = () => screen.queryByRole('button', { name: /^Foto aufnehmen/ }) as HTMLButtonElement | null;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
async function openSheet() {
  await waitFor(() => expect(button()).not.toBeNull());
  fireEvent.click(button()!);
  await screen.findByRole('dialog');
}
const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
/** An analysis the test answers. */
function pending() {
  let answer!: (r: AiAnalysisResult) => void;
  analyze.mockImplementation(() => new Promise((r) => (answer = r)));
  return (r = RESULT) => act(async () => answer(r));
}
const ADDED = [
  ['Alt', 100],
  ['Linsen', 150],
  ['Reis', 80],
];

describe('where the button is', () => {
  it.each([undefined, 'shopping:s1', 'training:t1', 'tgroup:t1'])('into %s: none', async (into) => {
    open(into);
    await screen.findByRole('tablist');
    await settle();
    expect(button()).toBeNull();
  });

  it('none with the AI off on the server', async () => {
    ai.status = 'off';
    open('meal:m1');
    await screen.findByRole('link', { name: 'Barcode scannen' });
    await settle();
    expect(button()).toBeNull();
  });

  it('disabled offline, and it says why', async () => {
    ai.status = 'offline';
    open('meal:m1');
    await screen.findByRole('link', { name: 'Barcode scannen' });
    expect(button()!.disabled).toBe(true);
    expect(button()!.getAttribute('aria-label')).toBe('Foto aufnehmen (nur online)');
  });

  it('none while the search replaces the food of one review row', async () => {
    const row = (await db.aiQueue.get(1))!;
    await db.aiQueue.update(1, { draft: { ...currentDraft(row), searchRowKey: 'ai-0' } });
    open('ai:1');
    await screen.findByRole('link', { name: 'Barcode scannen' });
    await settle();
    expect(button()).toBeNull();
  });
});

describe('what the analysis found', () => {
  it.each([
    ['meal:m1', '/meals/m1', { name: 'Bowl', photo: 'keep' }],
    ['log:m1:v1', '/meals/m1', { name: 'Bowl', photo: 'keep' }],
    ['group:g1', '/diary-group/g1', { name: 'Teller', analysis: undefined }],
    ['ai:1', '/photo', { name: 'Teller' }],
  ] as [Target, string, object][])('%s: added below, back in the editor', async (into, path, rest) => {
    analyze.mockResolvedValue(RESULT);
    const router = open(into);
    await openSheet();
    press('Analysieren');
    await waitFor(() => expect(router.state.location.pathname).toBe(path));
    expect(await targets[into]()).toEqual({ ...rest, items: ADDED });
    expect(toasts.success).toEqual(['2\u00a0Zutaten hinzugefügt']);
    // The photo goes nowhere, nothing waits.
    expect(await db.photos.count()).toBe(0);
    expect(await db.aiPhotos.count()).toBe(0);
    expect(await db.aiQueue.count()).toBe(1);
  });

  it('a second photo adds to what the first one added', async () => {
    analyze.mockResolvedValue(RESULT);
    for (let i = 0; i < 2; i++) {
      const router = open('meal:m1');
      await openSheet();
      press('Analysieren');
      await waitFor(() => expect(router.state.location.pathname).toBe('/meals/m1'));
      cleanup();
    }
    expect((await targets['meal:m1']())!.items).toEqual([...ADDED, ...ADDED.slice(1)]);
  });

  it('a half portion of a meal being logged: the amounts of the photo are the amounts eaten', async () => {
    const meal = (await db.meals.get('m1'))!;
    await mealLogDrafts.write(db, { ...mealLogStart('v1')(meal), factor: 0.5 });
    analyze.mockResolvedValue(RESULT);
    const router = open('log:m1:v1');
    await openSheet();
    press('Analysieren');
    await waitFor(() => expect(router.state.location.pathname).toBe('/meals/m1'));
    expect((await targets['log:m1:v1']())!.items).toEqual([
      ['Alt', 100],
      ['Linsen', 300],
      ['Reis', 160],
    ]);
  });

  it('a review keeps the other candidates, and its own analysis learns nothing from them', async () => {
    analyze.mockResolvedValue(RESULT);
    const router = open('ai:1');
    await openSheet();
    press('Analysieren');
    await waitFor(() => expect(router.state.location.pathname).toBe('/photo'));
    const row = (await db.aiQueue.get(1))!;
    expect(row.draft!.rows[1]!.candidates.map((c) => c.name)).toEqual(['Linsen', 'Linsen roh']);
    expect(new Set(row.draft!.rows.map((r) => r.key)).size).toBe(3);
    const picked = row.draft!.rows.map((r, i) => (i === 1 ? { ...r, foodId: 'bls:Linsen roh' } : r));
    expect(draftChoices(row, { ...row.draft!, rows: picked })).toEqual([]);
  });

  it('nothing recognised: said, the target stays and so does the sheet', async () => {
    analyze.mockResolvedValue({ ...RESULT, items: [] });
    const router = open('meal:m1');
    await openSheet();
    press('Analysieren');
    await waitFor(() => expect(toasts.error).toEqual(['Kein Essen erkannt']));
    expect(await targets['meal:m1']()).toBeNull();
    expect(router.state.location.pathname).toBe('/add');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('the meal was deleted meanwhile: said, never revived', async () => {
    const answer = pending();
    open('meal:m1');
    await openSheet();
    press('Analysieren');
    await waitFor(() => expect(analyze).toHaveBeenCalled());
    await deleteRecord(db, 'meals', 'm1');
    await answer();
    await waitFor(() => expect(toasts.error).toEqual(['Das Meal gibt es nicht mehr']));
    expect(await targets['meal:m1']()).toBeNull();
  });
});

describe('never twice, never elsewhere', () => {
  it('two quick taps: one analysis, added once', async () => {
    const answer = pending();
    const router = open('meal:m1');
    await openSheet();
    const go = screen.getByRole('button', { name: 'Analysieren' });
    act(() => {
      go.click();
      go.click();
    });
    await answer();
    await waitFor(() => expect(router.state.location.pathname).toBe('/meals/m1'));
    expect(analyze).toHaveBeenCalledTimes(1);
    expect((await targets['meal:m1']())!.items).toEqual(ADDED);
  });

  it('a tap while the way back is still under way starts no second analysis', async () => {
    analyze.mockResolvedValue(RESULT);
    const router = open('meal:m1');
    await openSheet();
    vi.spyOn(router, 'navigate').mockImplementation(() => new Promise(() => {}));
    press('Analysieren');
    await waitFor(() => expect(toasts.success).toHaveLength(1));
    await settle();
    press('Analysieren');
    await settle();
    expect(analyze).toHaveBeenCalledTimes(1);
    expect((await targets['meal:m1']())!.items).toEqual(ADDED);
  });

  it('a device that fails while adding: nothing is in, and the next tap adds once without a second payment', async () => {
    analyze.mockResolvedValue(RESULT);
    const router = open('meal:m1');
    await openSheet();
    vi.spyOn(db.foodCache, 'put').mockRejectedValueOnce(new Error('full'));
    press('Analysieren');
    await waitFor(() => expect(toasts.error).toHaveLength(1));
    await settle();
    press('Analysieren');
    await waitFor(() => expect(router.state.location.pathname).toBe('/meals/m1'));
    expect((await targets['meal:m1']())!.items).toEqual(ADDED);
    expect(analyze.mock.calls[1]![3]).toBe(analyze.mock.calls[0]![3]);
  });

  it('a long analysis while a meal is logged lands in the visit it began in, not in a newer one', async () => {
    const [mine, newer] = [uuidv7(Date.now() - 25 * 60 * 60 * 1000), uuidv7()];
    const meal = (await db.meals.get('m1'))!;
    await mealLogDrafts.write(db, { ...mealLogStart(mine)(meal), name: 'Mein Besuch' });
    const answer = pending();
    const router = open(`log:m1:${mine}`);
    await openSheet();
    press('Analysieren');
    await waitFor(() => expect(analyze).toHaveBeenCalled());
    // Meanwhile the same meal is opened anew (another window).
    await mealLogDrafts.write(db, { ...mealLogStart(newer)(meal), name: 'Neuer Besuch' });
    writeLogVisit(newer, null);
    await answer();
    await waitFor(() => expect(router.state.location.pathname).toBe('/meals/m1'));
    const names = async (visit: string) =>
      (await mealLogDrafts.read(db, visitSlot('m1', visit)))!.items.map((i) => i.name);
    expect(await names(mine)).toEqual(['Alt', 'Linsen', 'Reis']);
    expect(await names(newer)).toEqual(['Alt']);
    // The way back goes on with that visit; the meal itself and its editor know nothing of it.
    expect(readLogVisit('the entry it opens under')).toBe(mine);
    expect(await targets['meal:m1']()).toBeNull();
    expect((await db.meals.get('m1'))!.items).toHaveLength(1);
  });

  it('"Abbrechen" during the analysis: its answer is dropped', async () => {
    const answer = pending();
    const router = open('meal:m1');
    await openSheet();
    press('Analysieren');
    fireEvent.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((analyze.mock.calls[0]![4] as AbortSignal).aborted).toBe(true);
    await answer();
    await settle();
    expect(await targets['meal:m1']()).toBeNull();
    expect(router.state.location.pathname).toBe('/add');
    expect(toasts).toEqual({ error: [], success: [] });
  });

  it('the page left during the analysis: nothing is added, nobody is taken back', async () => {
    const answer = pending();
    const router = open('group:g1');
    await openSheet();
    press('Analysieren');
    await waitFor(() => expect(analyze).toHaveBeenCalled());
    await act(async () => void (await router.navigate({ to: '/more' } as never)));
    await answer();
    await settle();
    expect(await targets['group:g1']()).toBeNull();
    expect(router.state.location.pathname).toBe('/more');
    expect(toasts).toEqual({ error: [], success: [] });
  });

  it.each([
    [new TimeoutError(), 'Die Analyse hat zu lange gedauert'],
    [new OfflineError(), 'Offline. Analysieren geht nur mit Verbindung'],
  ])('%s: said once, never repeated by itself; the same photo again has the same key', async (e, text) => {
    analyze.mockRejectedValue(e);
    open('meal:m1');
    await openSheet();
    press('Analysieren');
    await waitFor(() => expect(toasts.error).toEqual([text]));
    await settle();
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(await db.aiQueue.count()).toBe(1);
    expect(await targets['meal:m1']()).toBeNull();
    press('Analysieren');
    await waitFor(() => expect(toasts.error).toHaveLength(2));
    press('Anderes Foto');
    await waitFor(() => expect(toasts.error).toHaveLength(3));
    const keys = analyze.mock.calls.map((c) => c[3] as string);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
