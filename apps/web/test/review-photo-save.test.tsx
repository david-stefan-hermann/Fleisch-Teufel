import { uuidv7, type AiAnalysisResult } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { ResultEditor } from '@/features/ai/ReviewStep';
import { discardQueueItem } from '@/features/ai/queue';

/** Photos added in the AI review: logging waits for them, a failure is said, a review that is gone takes none. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db, useSessionContext: () => ({ serverInfo: null }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));
vi.mock('@/lib/logFlow', async (original) => ({
  ...(await original<object>()),
  useReturnToDiary: () => async () => {},
}));
vi.mock('@/components/cameraWarmup', () => ({ warmUpCamera: () => {} }));
const errors = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(() => 0, {
    success: () => 0,
    error: (m: string) => errors.push(m),
    undo: () => 0,
    dismiss: () => {},
  }),
}));
// The sheet hands over a photo whose bytes the test holds back.
const photo = vi.hoisted(() => ({ next: () => Promise.resolve(new ArrayBuffer(0)) }));
vi.mock('@/components/PhotoCaptureSheet', () => ({
  PhotoCaptureSheet: (p: { onSubmit: (b: Blob[]) => void }) => (
    <button
      type="button"
      onClick={() => p.onSubmit([{ type: 'image/jpeg', arrayBuffer: photo.next } as unknown as Blob])}
    >
      Übernehmen
    </button>
  ),
}));

let localId: number;
let read: { give: (bytes: number[]) => void; fail: () => void };
beforeEach(async () => {
  db = new UserDb(`rps-${uuidv7()}`);
  errors.length = 0;
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  photo.next = () =>
    new Promise((resolve, reject) => {
      read = { give: (b) => resolve(new Uint8Array(b).buffer), fail: () => reject(new Error('unreadable')) };
    });
  const food = {
    id: 'bls:Nudeln',
    source: 'bls',
    sourceId: 'Nudeln',
    name: 'Nudeln',
    nameEn: null,
    brand: null,
    group: null,
    unit: 'g',
    nutrients: { ENERCC: 120 },
    portions: [],
  };
  const row = { key: 'ai-0', name: 'Nudeln', candidates: [food], foodId: food.id, grams: 100 };
  const item = {
    createdAt: 1,
    date: '2026-12-18',
    meal: 1,
    text: '',
    status: 'done',
    result: {
      analysisId: 'a',
      items: [],
      notes: null,
      model: 'm',
      usage: { costUsd: 0 },
    } as unknown as AiAnalysisResult,
    draft: { meal: 1, mealName: 'Nudeln', rows: [row] },
  } as unknown as AiQueueItem;
  localId = (await db.aiQueue.add(item)) as number;
  await db.aiPhotos.add({ localId, bytes: new ArrayBuffer(1), type: 'image/jpeg', createdAt: 1 } as never);
  render(<ResultEditor item={{ ...item, localId }} busy={false} onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Fotos hinzufügen' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Übernehmen' }));
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
const log = () => fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));

it('"Eintragen" waits for a photo on its way and logs once with it', async () => {
  log();
  await settle();
  expect(await db.foodEntries.count()).toBe(0);
  await act(async () => read.give([1, 2]));
  await waitFor(async () => expect(await db.foodEntries.count()).toBe(1));
  expect((await db.foodEntries.toArray())[0]!.photoIds).toHaveLength(2);
  expect(await db.aiPhotos.count()).toBe(0);
});

it('a photo that fails is said and logs nothing; the next tap logs without it', async () => {
  log();
  await settle();
  await act(async () => read.fail());
  await settle();
  expect(errors).toHaveLength(1);
  expect(await db.foodEntries.count()).toBe(0);
  log();
  await waitFor(async () => expect(await db.foodEntries.count()).toBe(1));
});

it('a review discarded meanwhile takes no photo', async () => {
  await discardQueueItem(db, localId);
  await act(async () => read.give([1]));
  await settle();
  expect(await db.aiPhotos.count()).toBe(0);
  expect(errors).toEqual([]);
});
