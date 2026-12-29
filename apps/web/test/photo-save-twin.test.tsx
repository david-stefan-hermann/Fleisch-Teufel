import { uuidv7, type MealItem, type TrainingItem } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Blob as NodeBlob } from 'node:buffer';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveTraining } from '@/db/entries';
import { groupEntries } from '@/db/groupDraft';
import { trainingGroupEntries } from '@/db/trainingGroupDraft';
import { saveRecord } from '@/db/write';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { TrainingLogEditor } from '@/features/exercise/TrainingLogEditor';
import { MealEditor } from '@/features/meals/MealEditor';
import { MealLogEditor } from '@/features/meals/MealLogEditor';
import { pickItem } from './headMenu';

/**
 * Twins: every page that adds a photo to a draft (edit and log a saved meal or training, the page of a logged meal
 * group and of a training package) and is saved while that photo is still on its way into the draft. The tap
 * counts and so does the photo: saving waits for it, busy. A photo that cannot be read saves nothing.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
const DAY = '2026-12-20';
const route = vi.hoisted(() => ({ params: {} as Record<string, string>, search: {} as object }));
const blocker = vi.hoisted(() => ({
  status: 'idle' as 'idle' | 'blocked',
  reset: vi.fn(),
  proceed: vi.fn(),
  asks: (() => false) as (to: unknown) => boolean,
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
  useParams: () => route.params,
  useSearch: () => route.search,
  useBlocker: (o: { shouldBlockFn: (to: unknown) => boolean }) => {
    blocker.asks = o.shouldBlockFn;
    return blocker;
  },
  useRouter: () => ({
    history: { length: 1, back: vi.fn(), go: vi.fn(), location: { state: {} } },
    subscribe: () => () => {},
    navigate: async () => {},
  }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', search: {}, state: {} } }),
}));
const toasts = vi.hoisted(() => ({ errors: [] as string[] }));
vi.mock('@/lib/notify', async (orig) => ({
  ...(await orig<typeof import('@/lib/notify')>()),
  notify: Object.assign(() => 0, {
    success: () => 0,
    error: (text: string) => toasts.errors.push(text),
    undo: () => 0,
    dismiss: () => 0,
  }),
}));
/** The photo on its way: each one waits here until the test lets it through or fails it. */
const photos = vi.hoisted(() => ({
  waiting: [] as { through: (bytes: number[]) => void; fail: () => void }[],
  next: () =>
    new Promise<ArrayBuffer>((resolve, reject) =>
      photos.waiting.push({
        through: (bytes) => resolve(new Uint8Array(bytes).buffer),
        fail: () => reject(new Error('unreadable')),
      }),
    ),
}));
// The editors compress on the page, ...
vi.mock('@/features/ai/image', async (orig) => ({
  ...(await orig<typeof import('@/features/ai/image')>()),
  compressImage: async () =>
    new NodeBlob([new Uint8Array(await photos.next())], { type: 'image/jpeg' }) as unknown as Blob,
}));
// ... the diary pages get the compressed photo from the sheet and store it.
vi.mock('@/components/PhotoCaptureSheet', () => ({
  PhotoCaptureSheet: ({ onSubmit }: { onSubmit: (b: Blob[]) => void }) => (
    <button
      type="button"
      onClick={() => onSubmit([{ type: 'image/jpeg', arrayBuffer: photos.next } as unknown as Blob])}
    >
      Übergeben
    </button>
  ),
}));
vi.mock('@/components/cameraWarmup', () => ({ warmUpCamera: () => {} }));

let db: UserDb;
let groupId = '';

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
const items = [item('Reis'), item('Huhn')];
const activities: TrainingItem[] = [
  { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
  { typeKey: 'running', typeName: 'Laufen / Joggen', minutes: 20, intensity: 'light', note: null },
];

interface Side {
  name: string;
  page: () => Promise<ReactElement>;
  footer: string;
  /** What is stored: the photo's bytes and the name; null while nothing was saved or logged. */
  saved: () => Promise<{ bytes: number[]; name: string } | null>;
  pick: () => Promise<void>;
}

const bytesOf = async (id: string | null | undefined) =>
  id ? [...new Uint8Array((await db.photos.get(id))!.bytes!)] : [];
const saved = async (name: string | null | undefined, id: string | null | undefined) =>
  !id && (name ?? 'Montag') === 'Montag' ? null : { bytes: await bytesOf(id), name: name ?? 'Montag' };

async function pickInEditor() {
  const input = await waitFor(() => {
    const found = document.querySelectorAll<HTMLInputElement>('main input[type=file]')[1];
    expect(found).toBeTruthy();
    return found!;
  });
  await act(async () => {
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
  });
}
async function pickInDiary() {
  fireEvent.click(await screen.findByRole('button', { name: 'Foto aufnehmen oder wählen' }));
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Übergeben' })));
}

const sides: Side[] = [
  {
    name: 'Meal bearbeiten',
    page: async () => <MealEditor meal={(await db.meals.get('saved'))!} />,
    footer: 'Speichern',
    saved: async () => {
      const m = (await db.meals.get('saved'))!;
      return saved(m.name, m.photoId);
    },
    pick: pickInEditor,
  },
  {
    name: 'Training bearbeiten',
    page: async () => {
      route.params = { templateId: 'savedT' };
      return <TrainingEditorPage />;
    },
    footer: 'Speichern',
    saved: async () => {
      const t = (await db.exerciseTemplates.get('savedT'))!;
      return saved(t.name, t.photoId);
    },
    pick: pickInEditor,
  },
  {
    name: 'Meal eintragen',
    page: async () => <MealLogEditor meal={(await db.meals.get('saved'))!} date={DAY} mealIndex={0} />,
    footer: 'Eintragen',
    saved: async () => {
      const logged = await db.foodEntries.filter((e) => e.groupId !== 'g1').toArray();
      if (logged.length === 0) return null;
      expect(logged).toHaveLength(2);
      return { bytes: await bytesOf(logged[0]!.photoIds?.[0]), name: logged[0]!.groupName ?? 'Montag' };
    },
    pick: pickInEditor,
  },
  {
    name: 'Training eintragen',
    page: async () => <TrainingLogEditor template={(await db.exerciseTemplates.get('savedT'))!} date={DAY} />,
    footer: 'Eintragen',
    saved: async () => {
      const logged = await db.exerciseEntries.filter((e) => e.groupId !== groupId).toArray();
      if (logged.length === 0) return null;
      expect(logged).toHaveLength(2);
      return { bytes: await bytesOf(logged[0]!.photoIds?.[0]), name: logged[0]!.groupName ?? 'Montag' };
    },
    pick: pickInEditor,
  },
  {
    name: 'Tagebuchgruppe',
    page: async () => {
      route.params = { groupId: 'g1' };
      return <DiaryGroupPage />;
    },
    footer: 'Änderungen übernehmen',
    saved: async () => {
      const [e] = await groupEntries(db, 'g1', DAY);
      return saved(e!.groupName, e!.photoIds?.at(-1));
    },
    pick: pickInDiary,
  },
  {
    name: 'Trainingspaket',
    page: async () => {
      route.params = { groupId };
      return <DiaryTrainingPage />;
    },
    footer: 'Änderungen übernehmen',
    saved: async () => {
      const [e] = await trainingGroupEntries(db, groupId, DAY);
      return saved(e!.groupName, e!.photoIds?.at(-1));
    },
    pick: pickInDiary,
  },
];

beforeEach(async () => {
  db = new UserDb(`photo-save-${uuidv7()}`);
  photos.waiting.length = 0;
  toasts.errors.length = 0;
  route.search = { date: DAY };
  blocker.status = 'idle';
  blocker.reset.mockClear();
  blocker.proceed.mockClear();
  await saveRecord(db, 'meals', { id: 'saved', name: 'Montag', items, photoId: null, cookedGrams: null });
  for (const [k, i] of items.entries())
    await saveRecord(db, 'foodEntries', {
      ...i,
      id: `e${k}`,
      date: DAY,
      meal: 0,
      loggedAt: k + 1,
      mealId: 'saved',
      aiAnalysisId: null,
      groupId: 'g1',
      groupName: null,
      photoId: null,
      photoIds: [],
      note: null,
      diaryMealId: null,
    });
  await saveTraining(db, { name: 'Montag', items: activities }, 'savedT');
  const [id] = await logTrainings(
    db,
    DAY,
    activities.map(({ typeName: name, ...i }) => ({
      ...i,
      name,
      met: 5,
      weightKg: 80,
      kcal: 100,
      templateId: 'savedT',
      group: 'p',
    })),
  );
  groupId = (await db.exerciseEntries.get(id!))!.groupId!;
  let n = 0;
  // jsdom has no object URLs.
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
const footer = () => document.querySelector<HTMLButtonElement>('[data-page-footer] button')!;
const through = (n: number, bytes: number[]) => act(async () => photos.waiting[n]!.through(bytes));

async function open(side: Side) {
  // The training editor is the page without a day.
  if (side.name === 'Training bearbeiten') route.search = {};
  const view = render(await side.page());
  await screen.findByRole('button', { name: 'Montag, Name ändern' });
  expect(footer().textContent).toBe(side.footer);
  return view;
}
async function rename(name: string) {
  fireEvent.click(screen.getByRole('button', { name: /, Name ändern$/ }));
  const field = await screen.findByLabelText('Name');
  fireEvent.change(field, { target: { value: name } });
  fireEvent.keyDown(field, { key: 'Enter' });
  fireEvent.blur(field);
  await settle();
}
/** The drafts and waiting photos on the device. */
const drafts = async () => (await db.kv.toCollection().primaryKeys()).filter((k) => /Draft/.test(String(k)));
const leaving = () => blocker.asks({ next: { pathname: '/', search: {} } });

describe('saving while a photo is still on its way', () => {
  it.each(sides)(
    '$name: waits, busy, and saves once with the photo and the edits made meanwhile',
    async (s) => {
      await open(s);
      await s.pick();
      // Nothing else is changed: the photo alone makes the page worth saving.
      expect(footer().disabled).toBe(false);
      fireEvent.click(footer());
      await settle();
      expect(footer().getAttribute('aria-busy') ?? String(footer().disabled)).toBe('true');
      expect(await s.saved()).toBeNull();
      await rename('Dienstag');
      fireEvent.click(footer());
      expect(await s.saved()).toBeNull();
      await through(0, [7, 8]);
      await waitFor(async () => expect(await s.saved()).toEqual({ bytes: [7, 8], name: 'Dienstag' }));
      await settle();
      expect(await s.saved()).toEqual({ bytes: [7, 8], name: 'Dienstag' });
      expect(await drafts()).toEqual([]);
      expect(toasts.errors).toEqual([]);
    },
  );

  it.each(sides)('$name: a photo that fails saves nothing, says so and leaves the page open', async (s) => {
    await open(s);
    await rename('Dienstag');
    await s.pick();
    fireEvent.click(footer());
    await settle();
    await act(async () => photos.waiting[0]!.fail());
    await settle();
    expect(toasts.errors).toHaveLength(1);
    expect(await s.saved()).toBeNull();
    expect(footer().disabled).toBe(false);
    // The next tap is the person's decision: without the photo.
    fireEvent.click(footer());
    await waitFor(async () => expect(await s.saved()).toEqual({ bytes: [], name: 'Dienstag' }));
  });

  it.each(sides)('$name: leaving asks; "Verwerfen" drops the photo for good', async (s) => {
    const view = await open(s);
    expect(leaving()).toBe(false);
    await s.pick();
    expect(leaving()).toBe(true);
    blocker.status = 'blocked';
    view.rerender(await s.page());
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Verwerfen' }));
    await waitFor(() => expect(blocker.proceed).toHaveBeenCalled());
    await through(0, [1]);
    await settle();
    expect(await drafts()).toEqual([]);
    expect(await s.saved()).toBeNull();
    expect(toasts.errors).toEqual([]);
  });

  it.each(sides)('$name: saving from the leave dialog waits too', async (s) => {
    const view = await open(s);
    await s.pick();
    blocker.status = 'blocked';
    view.rerender(await s.page());
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^(Speichern|Eintragen|Übernehmen)$/ }));
    await settle();
    expect(blocker.proceed).not.toHaveBeenCalled();
    await through(0, [3]);
    await waitFor(async () => expect(await s.saved()).toEqual({ bytes: [3], name: 'Montag' }));
    await waitFor(() => expect(blocker.proceed).toHaveBeenCalled());
  });

  it.each(sides)('$name: a second photo that fails leaves the first one waiting', async (s) => {
    await open(s);
    await s.pick();
    await through(0, [1]);
    await screen.findByRole('img', { name: 'Foto von Montag' });
    await s.pick();
    fireEvent.click(footer());
    await settle();
    await act(async () => photos.waiting[1]!.fail());
    await settle();
    expect(await s.saved()).toBeNull();
    fireEvent.click(footer());
    await waitFor(async () => expect(await s.saved()).toEqual({ bytes: [1], name: 'Montag' }));
  });

  // The editors of saved things: a visit of a log page ends with its page here (the stubbed history knows none).
  it.each(sides.slice(0, 2))(
    '$name: the page left for the search and opened again takes the photo',
    async (s) => {
      const view = await open(s);
      await s.pick();
      view.unmount();
      await open(s);
      expect(leaving()).toBe(true);
      fireEvent.click(footer());
      await settle();
      expect(await s.saved()).toBeNull();
      await through(0, [5]);
      await waitFor(async () => expect(await s.saved()).toEqual({ bytes: [5], name: 'Montag' }));
    },
  );

  it.each(sides.slice(4))('$name: „„Montag“ aktualisieren“ waits for the photo', async (s) => {
    await open(s);
    await s.pick();
    await pickItem(/^Aktionen für /, '„Montag“ aktualisieren');
    await settle();
    expect(await s.saved()).toBeNull();
    await through(0, [9]);
    await waitFor(async () => expect(await s.saved()).toEqual({ bytes: [9], name: 'Montag' }));
    const [meal, training] = [await db.meals.get('saved'), await db.exerciseTemplates.get('savedT')];
    expect(await bytesOf(meal!.photoId ?? training!.photoId)).toEqual([9]);
  });
});
