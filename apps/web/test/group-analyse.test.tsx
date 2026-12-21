import { uuidv7, type AiAnalysisResult, type FoodEntry } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { readDraftPhotos } from '@/db/draftPhotos';
import { groupEntries, groupDraftPhotosKey, readGroupDraft } from '@/db/groupDraft';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { ApiError, TimeoutError } from '@/lib/api';
import { headItem, headItems } from './headMenu';
import { shownName } from './rename';

/*
 * Plan 2026-12-koepfe-ein-menue, H3: every logged meal group can be analysed from its page's ⋯. Without a
 * photo "Analysieren" opens the photo sheet and analyses what it took; with photos "Neu analysieren" asks
 * first. The result replaces the ingredients of the draft only (nothing stored before "Änderungen
 * übernehmen"), a group of a saved meal keeps its name; the server's budget answers as a toast; a timeout
 * is never repeated by itself.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
const DAY = '2026-12-20';
const route = { groupId: 'g1' };
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
  useParams: () => ({ groupId: route.groupId }),
  useSearch: () => ({ date: DAY }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn(), location: { state: {} } } }),
  useBlocker: () => ({ status: 'idle', reset: vi.fn(), proceed: vi.fn() }),
}));
const toasts = vi.hoisted(() => ({ error: [] as string[], success: [] as string[] }));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: (m: string) => toasts.success.push(m),
    error: (m: string) => toasts.error.push(m),
    undo: () => 0,
    dismiss: () => {},
  });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});
// The camera sheet as a stub: its footer words and one photo handed over.
vi.mock('@/components/PhotoCaptureSheet', () => ({
  PhotoCaptureSheet: (p: { footerLabel: (n: number) => string; onSubmit: (b: Blob[]) => void }) => (
    <div role="dialog" aria-label="Kamera">
      <button type="button" onClick={() => p.onSubmit([new Blob(['x'], { type: 'image/jpeg' })])}>
        {p.footerLabel(1)}
      </button>
    </div>
  ),
}));
vi.mock('@/components/cameraWarmup', () => ({ warmUpCamera: () => {} }));
const analyze = vi.hoisted(() => vi.fn());
vi.mock('@/features/ai/queue', () => ({ analyzePhotos: analyze }));
vi.mock('@/foods/foodService', async (orig) => ({
  ...(await orig<typeof import('@/foods/foodService')>()),
  rememberFood: async () => {},
}));

let db: UserDb;
let at = 0;
const mealId = 'meal-1';

function food(patch: Partial<FoodEntry> & Pick<FoodEntry, 'name'>): Promise<FoodEntry> {
  return saveRecord(db, 'foodEntries', {
    id: uuidv7(),
    date: DAY,
    meal: 0,
    loggedAt: ++at,
    foodId: `bls:${patch.name}`,
    source: 'bls',
    brand: null,
    grams: 100,
    portionLabel: '100 g',
    portionGrams: 100,
    quantity: 1,
    per100: { ENERCC: 100 },
    nutrients: { ENERCC: 100 },
    mealId: null,
    aiAnalysisId: null,
    groupId: 'g1',
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    ...patch,
  } as FoodEntry);
}

/** A group logged from the saved meal "Bowl" (no photo anywhere). */
async function seedMealGroup() {
  await saveRecord(db, 'meals', {
    id: mealId,
    name: 'Bowl',
    items: [
      {
        foodId: 'bls:Reis',
        source: 'bls',
        name: 'Reis',
        brand: null,
        grams: 100,
        portionLabel: '100 g',
        portionGrams: 100,
        quantity: 1,
        per100: { ENERCC: 100 },
        nutrients: { ENERCC: 100 },
      },
    ],
    photoId: null,
    cookedGrams: null,
  });
  await food({ name: 'Reis', mealId });
  await food({ name: 'Huhn', mealId });
}

const RESULT: AiAnalysisResult = {
  analysisId: 'an-1',
  dishName: 'Curry',
  items: [
    {
      name: 'Linsen',
      grams: 150,
      confidence: 'high',
      preparation: null,
      packaged: false,
      searchTerms: ['Linsen'],
      candidates: [
        {
          score: 1,
          food: {
            id: 'bls:linsen',
            source: 'bls',
            name: 'Linsen gekocht',
            brand: null,
            unit: 'g',
            nutrients: { ENERCC: 120 },
            portions: [],
          } as never,
        },
      ],
    },
  ],
  notes: null,
  model: 'claude',
  usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.01 },
};

beforeEach(async () => {
  db = new UserDb(`ga-${uuidv7()}`);
  toasts.error.length = 0;
  toasts.success.length = 0;
  analyze.mockReset();
  route.groupId = 'g1';
  let n = 0;
  // jsdom has no object URLs.
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 80)));

describe('"Analysieren" on every logged group', () => {
  it('a saved meal group without a photo: "Analysieren" opens the sheet, the result replaces the draft only', async () => {
    await seedMealGroup();
    analyze.mockResolvedValue(RESULT);
    render(<DiaryGroupPage />);
    expect(await shownName()).toBe('Bowl');
    const items = await headItems();
    expect(items[0]).toMatchObject({ text: 'Analysieren', disabled: false });
    expect(items.some((i) => i.text === 'Neu analysieren')).toBe(false);
    fireEvent.click(await headItem('Analysieren'));
    const sheet = await screen.findByRole('dialog', { name: 'Kamera' });
    // The camera flow's word on its footer.
    const handOver = within(sheet).getByRole('button', { name: 'Analysieren (1 Foto)' });
    fireEvent.click(handOver);
    await waitFor(() => expect(analyze).toHaveBeenCalledTimes(1));
    expect((analyze.mock.calls[0]![0] as Blob[]).length).toBe(1);
    await waitFor(async () =>
      expect((await readGroupDraft(db, 'g1'))?.items.map((i) => i.name)).toEqual(['Linsen gekocht']),
    );
    const draft = (await readGroupDraft(db, 'g1'))!;
    expect(draft.aiAnalysisId).toBe('an-1');
    // A group of a saved meal keeps its name.
    expect(draft.name).toBe('Bowl');
    expect(await readDraftPhotos(db, groupDraftPhotosKey('g1'))).toHaveLength(1);
    // Nothing stored yet.
    expect((await groupEntries(db, 'g1', DAY)).map((e) => e.name)).toEqual(['Reis', 'Huhn']);
    await settle();
    expect(screen.getAllByText('Linsen gekocht').length).toBeGreaterThan(0);
    expect(screen.queryByText('Huhn')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(async () =>
      expect((await groupEntries(db, 'g1', DAY)).map((e) => e.name)).toEqual(['Linsen gekocht']),
    );
    const [entry] = await groupEntries(db, 'g1', DAY);
    expect(entry!.aiAnalysisId).toBe('an-1');
    expect(entry!.mealId).toBe(mealId);
    expect(entry!.groupName).toBeNull();
    expect(entry!.photoIds).toHaveLength(1);
  });

  it('a group with photos: "Neu analysieren" (the dialog), no "Analysieren"', async () => {
    await food({ name: 'Reis', groupName: 'Teller', photoId: 'p1', photoIds: ['p1'], aiAnalysisId: 'old' });
    render(<DiaryGroupPage />);
    const items = await headItems();
    expect(items[0]!.text).toBe('Neu analysieren');
    expect(items.some((i) => i.text === 'Analysieren')).toBe(false);
  });

  it('the budget answer is a toast, the draft stays', async () => {
    await seedMealGroup();
    analyze.mockRejectedValue(new ApiError(429, 'ai_budget'));
    render(<DiaryGroupPage />);
    fireEvent.click(await headItem('Analysieren'));
    fireEvent.click(await screen.findByRole('button', { name: 'Analysieren (1 Foto)' }));
    await waitFor(() => expect(toasts.error).toHaveLength(1));
    expect(toasts.error[0]).not.toBe('');
    expect((await readGroupDraft(db, 'g1'))?.items.map((i) => i.name) ?? ['Reis', 'Huhn']).toEqual([
      'Reis',
      'Huhn',
    ]);
  });

  it('a timeout is said once and never repeated by itself', async () => {
    await seedMealGroup();
    analyze.mockRejectedValue(new TimeoutError());
    render(<DiaryGroupPage />);
    fireEvent.click(await headItem('Analysieren'));
    fireEvent.click(await screen.findByRole('button', { name: 'Analysieren (1 Foto)' }));
    await waitFor(() => expect(toasts.error).toEqual(['Die Analyse hat zu lange gedauert']));
    await settle();
    await settle();
    expect(analyze).toHaveBeenCalledTimes(1);
  });
});

/*
 * Plan 2026-12-lebensmittel-entwurf-und-gruppenfoto, P2: the one picture rule (`groupPicture`). What is
 * logged is logged: a group logged from a saved meal owns the meal's photo of that moment, a later change
 * or deletion of the meal never reaches it, the X on the group removes it for good. A group logged before
 * the rule (no list of its own, until `adoptGroupPhotos` ran) shows its saved meal's photo as a photo
 * like any other, with the X.
 */
describe('the photo of a logged group', () => {
  it('a group logged with the meal photo keeps it on its page when the meal changes or goes', async () => {
    await seedMealGroup();
    await db.photos.put({
      id: 'mp',
      bytes: new ArrayBuffer(3),
      type: 'image/jpeg',
      uploaded: 1,
      createdAt: 1,
    });
    await db.photos.put({
      id: 'mp2',
      bytes: new ArrayBuffer(3),
      type: 'image/jpeg',
      uploaded: 1,
      createdAt: 2,
    });
    for (const e of await groupEntries(db, 'g1', DAY))
      await patchRecord(db, 'foodEntries', e.id, { photoId: 'mp', photoIds: ['mp'] });
    await patchRecord(db, 'meals', mealId, { photoId: 'mp2' });
    const view = render(<DiaryGroupPage />);
    expect(await screen.findByRole('button', { name: 'Foto 1 entfernen' })).toBeTruthy();
    await deleteRecord(db, 'meals', mealId);
    await settle();
    expect(screen.getByRole('button', { name: 'Foto 1 entfernen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Foto 2 entfernen' })).toBeNull();
    // Removed on the group: gone for good, the saved meal's photo never comes back.
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 entfernen' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(async () =>
      expect((await groupEntries(db, 'g1', DAY)).map((e) => e.photoIds)).toEqual([[], []]),
    );
    view.unmount();
    await patchRecord(db, 'meals', mealId, { deleted: false } as never);
    render(<DiaryGroupPage />);
    await screen.findByRole('button', { name: 'Foto aufnehmen oder wählen' });
    expect(screen.queryByRole('button', { name: /^Foto \d+ entfernen$/ })).toBeNull();
  });

  /** "Bowl" with a photo; the group logged before the rule (no list of its own). */
  async function seedStandIn() {
    await seedMealGroup();
    await db.photos.put({
      id: 'mp',
      bytes: new ArrayBuffer(3),
      type: 'image/jpeg',
      uploaded: 1,
      createdAt: 1,
    });
    await patchRecord(db, 'meals', mealId, { photoId: 'mp' });
  }

  it('the saved meal photo stands in with the X; "Neu analysieren" sends what the page shows', async () => {
    await seedStandIn();
    analyze.mockResolvedValue(RESULT);
    render(<DiaryGroupPage />);
    expect(await screen.findByRole('button', { name: 'Foto 1 entfernen' })).toBeTruthy();
    const items = await headItems();
    expect(items[0]!.text).toBe('Neu analysieren');
    fireEvent.click(await headItem('Neu analysieren'));
    fireEvent.click(await screen.findByRole('button', { name: 'Neu analysieren' }));
    await waitFor(() => expect(analyze).toHaveBeenCalledTimes(1));
    expect((analyze.mock.calls[0]![0] as Blob[]).length).toBe(1);
  });

  it('removing the stand-in leaves the group without a photo, after a remount and after sync data', async () => {
    await seedStandIn();
    const view = render(<DiaryGroupPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Foto 1 entfernen' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(async () =>
      expect((await groupEntries(db, 'g1', DAY)).map((e) => e.photoIds)).toEqual([[], []]),
    );
    for (const e of await groupEntries(db, 'g1', DAY)) expect(e.photoId).toBeNull();
    // The saved meal is untouched.
    expect((await db.meals.get(mealId))!.photoId).toBe('mp');

    const photoLess = async () => {
      await screen.findByRole('button', { name: 'Foto aufnehmen oder wählen' });
      expect(screen.queryByRole('button', { name: /^Foto \d+ entfernen$/ })).toBeNull();
      const items = await headItems();
      expect(items[0]!.text).toBe('Analysieren');
      expect(items.some((i) => i.text === 'Neu analysieren')).toBe(false);
    };
    view.unmount();
    render(<DiaryGroupPage />);
    await photoLess();
    // Sync data arrives: the saved meal changes on another device (a new photo, another name).
    await db.photos.put({
      id: 'mp2',
      bytes: new ArrayBuffer(3),
      type: 'image/jpeg',
      uploaded: 1,
      createdAt: 2,
    });
    await patchRecord(db, 'meals', mealId, { photoId: 'mp2', name: 'Bowl neu' });
    await settle();
    await photoLess();
    // "Analysieren" opens the photo sheet, no call without a photo.
    fireEvent.click(await headItem('Analysieren'));
    expect(await screen.findByRole('dialog', { name: 'Kamera' })).toBeTruthy();
    expect(analyze).not.toHaveBeenCalled();
  });

  it('a deleted saved meal still stands in: the group shows what it was logged with', async () => {
    await seedStandIn();
    await deleteRecord(db, 'meals', mealId);
    render(<DiaryGroupPage />);
    expect(await screen.findByRole('button', { name: 'Foto 1 entfernen' })).toBeTruthy();
    expect((await headItems())[0]!.text).toBe('Neu analysieren');
  });
});
