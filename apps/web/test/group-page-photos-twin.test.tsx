import { uuidv7, type TrainingItem } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentType, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { readDraftPhotos } from '@/db/draftPhotos';
import { logTrainings, saveTraining } from '@/db/entries';
import { draftFromEntries, groupDraftKey, groupDraftPhotosKey, groupEntries } from '@/db/groupDraft';
import {
  draftFromTrainingEntries,
  trainingGroupDraftKey,
  trainingGroupDraftPhotosKey,
  trainingGroupEntries,
} from '@/db/trainingGroupDraft';
import { patchRecord, saveRecord } from '@/db/write';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { anatomy, closeMenu, openMenu, pickItem } from './headMenu';

/**
 * Twins (owner: "the same kind of thing looks and behaves the same"): the photo area on the page of a logged
 * meal group and of a logged training package (plan `docs/plans/2026-12-trainingsfotos-eigene-bilder.md`,
 * "Next step: photo area"). Both run the same steps here and must give the same answers. The one difference
 * is the analysis (`group-analyse.test.tsx`): it only makes sense for food.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
// The photo of the saved thing as the page last rendered it: the page shows nothing of it once the logged one
// has photos of its own, so a test cannot wait for it on the screen.
const page = vi.hoisted(() => ({ savedPhotoId: null as string | null | undefined }));
vi.mock('dexie-react-hooks', async (orig) => {
  const real = await orig<typeof import('dexie-react-hooks')>();
  const useLiveQuery = (...args: Parameters<typeof real.useLiveQuery>) => {
    const result: unknown = real.useLiveQuery(...args);
    const data = result as Record<'meal' | 'template', { photoId: string | null } | null> | undefined;
    const saved = data?.meal ?? data?.template;
    if (saved) page.savedPhotoId = saved.photoId;
    return result;
  };
  return { ...real, useLiveQuery };
});
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
const DAY = '2026-12-20';
const route = { groupId: '' };
const blocker = { status: 'idle' as 'idle' | 'blocked', reset: vi.fn(), proceed: vi.fn() };
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
  useParams: () => ({ groupId: route.groupId }),
  useSearch: () => ({ date: DAY }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn(), location: { state: {} } } }),
  useBlocker: () => blocker,
}));
const toasts = vi.hoisted(() => ({ undo: [] as { text: string; back: () => void; open: boolean }[] }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (text: string, back: () => void) => toasts.undo.push({ text, back, open: true }) - 1,
    dismiss: (id: number) => void (toasts.undo[id]!.open = false),
  }),
  notifyCopied: () => 0,
  ACTION_MS: 10_000,
}));
// The camera sheet as a stub that shows what it was given and hands over one photo.
vi.mock('@/components/PhotoCaptureSheet', () => ({
  PhotoCaptureSheet: (p: {
    title: string;
    max: number;
    hint: string;
    preset: unknown;
    footerLabel: (n: number) => string;
    onSubmit: (b: Blob[]) => void;
  }) => (
    <div role="dialog" aria-label={p.title}>
      <p data-testid="sheet">
        {JSON.stringify([p.max, p.hint, p.preset, p.footerLabel(0), p.footerLabel(2)])}
      </p>
      <button type="button" onClick={() => p.onSubmit([new Blob(['x'], { type: 'image/jpeg' })])}>
        {p.footerLabel(1)}
      </button>
    </div>
  ),
}));
vi.mock('@/components/cameraWarmup', () => ({ warmUpCamera: () => {} }));

let db: UserDb;

interface Side {
  Page: ComponentType;
  /** Logs "Montag" (two parts) from a saved thing with the photo `p0`. */
  seed(): Promise<void>;
  lists(): Promise<(string[] | null | undefined)[]>;
  savedPhoto(): Promise<string | null | undefined>;
  /** The saved thing gets another photo in its own editor. */
  changeSavedPhoto(photoId: string): Promise<unknown>;
  /** The parts of the saved thing, as stored. */
  savedParts(): Promise<string>;
  /** Another device changes a part. */
  elsewhere(): Promise<unknown>;
  /** Puts an open draft without changes, as an older app version stored it (no photo fields). */
  oldDraft(): Promise<unknown>;
  draftKey(): string;
  photosKey(): string;
  firstCard: RegExp;
}

const meal: Side = {
  Page: DiaryGroupPage,
  async seed() {
    const item = {
      source: 'bls' as const,
      brand: null,
      grams: 100,
      portionLabel: '100 g',
      portionGrams: 100,
      quantity: 1,
      per100: { ENERCC: 100 },
      nutrients: { ENERCC: 100 },
    };
    const items = ['Reis', 'Huhn'].map((name) => ({ ...item, foodId: `bls:${name}`, name }));
    await saveRecord(db, 'meals', { id: 'saved', name: 'Montag', items, photoId: 'p0', cookedGrams: null });
    route.groupId = 'g1';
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
        photoId: 'p0',
        photoIds: ['p0'],
        note: null,
        diaryMealId: null,
      });
  },
  lists: async () => (await groupEntries(db, 'g1', DAY)).map((e) => e.photoIds),
  savedPhoto: async () => (await db.meals.get('saved'))!.photoId,
  changeSavedPhoto: (photoId) => patchRecord(db, 'meals', 'saved', { photoId }),
  savedParts: async () => JSON.stringify((await db.meals.get('saved'))!.items),
  elsewhere: () => patchRecord(db, 'foodEntries', 'e1', { grams: 120, quantity: 1.2 }),
  oldDraft: async () =>
    db.kv.put({
      key: groupDraftKey('g1'),
      value: draftFromEntries(await groupEntries(db, 'g1', DAY), 'Montag'),
    }),
  draftKey: () => groupDraftKey(route.groupId),
  photosKey: () => groupDraftPhotosKey(route.groupId),
  firstCard: /Reis/,
};

const training: Side = {
  Page: DiaryTrainingPage,
  async seed() {
    const items: TrainingItem[] = [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
      { typeKey: 'running', typeName: 'Laufen / Joggen', minutes: 20, intensity: 'light', note: null },
    ];
    await saveTraining(db, { name: 'Montag', items, photoId: 'p0' }, 'saved');
    const [id] = await logTrainings(
      db,
      DAY,
      items.map(({ typeName: name, ...i }) => ({
        ...i,
        name,
        met: 5,
        weightKg: 80,
        kcal: 100,
        templateId: 'saved',
        group: 'p',
      })),
    );
    route.groupId = (await db.exerciseEntries.get(id!))!.groupId!;
  },
  lists: async () => (await trainingGroupEntries(db, route.groupId, DAY)).map((e) => e.photoIds),
  savedPhoto: async () => (await db.exerciseTemplates.get('saved'))!.photoId,
  changeSavedPhoto: (photoId) => patchRecord(db, 'exerciseTemplates', 'saved', { photoId }),
  savedParts: async () => {
    const { minutes, extraItems } = (await db.exerciseTemplates.get('saved'))!;
    return JSON.stringify([minutes, extraItems]);
  },
  elsewhere: async () =>
    patchRecord(db, 'exerciseEntries', (await trainingGroupEntries(db, route.groupId, DAY))[1]!.id, {
      note: 'Hügel',
    }),
  oldDraft: async () =>
    db.kv.put({
      key: trainingGroupDraftKey(route.groupId),
      value: draftFromTrainingEntries(await trainingGroupEntries(db, route.groupId, DAY), 'Montag'),
    }),
  draftKey: () => trainingGroupDraftKey(route.groupId),
  photosKey: () => trainingGroupDraftPhotosKey(route.groupId),
  firstCard: /Krafttraining/,
};

beforeEach(() => {
  blocker.status = 'idle';
  blocker.proceed.mockClear();
  toasts.undo.length = 0;
  let n = 0;
  // jsdom has no object URLs.
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const footer = () => screen.getByRole('button', { name: 'Änderungen übernehmen' }) as HTMLButtonElement;
const ADD = 'Foto aufnehmen oder wählen';
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

/**
 * Waits until the page shows this many photos, `neu` of them new. A photo is written to the device and read
 * back before it shows, so every step that adds, removes or restores one ends here.
 */
async function shows(total: number, neu = 0) {
  await waitFor(() => {
    expect(screen.queryAllByRole('button', { name: /^Foto \d+ anzeigen$/ })).toHaveLength(total);
    expect(screen.queryAllByText('Neu')).toHaveLength(neu);
  });
  // A stored picture is read from the device on its own.
  if (total) await screen.findByRole('img', { name: 'Foto von Montag' });
  else screen.getByRole('button', { name: ADD });
}

/** Adds one photo through the sheet; `total` and `neu` as they are with it. */
async function add(total: number, neu: number) {
  await click(ADD);
  await click('Hinzufügen (1 Foto)');
  await shows(total, neu);
}

/** The X of the n-th photo; `total` and `neu` as they are without it. */
async function remove(n: number, total: number, neu = 0) {
  await click(`Foto ${n} entfernen`);
  await shows(total, neu);
}

/**
 * Lets what a tap on a closed "Rückgängig" would have started reach the device, before a test reads that
 * nothing changed: reads of blob bytes and transactions on `kv` end in the order they began.
 */
async function flush() {
  await act(async () => {
    await new Blob(['x']).arrayBuffer();
    await db.transaction('rw', db.kv, () => db.kv.get('flush'));
  });
}

/** What the photo area shows: its buttons, badges, and that it stands between the title and the first card. */
function area(side: Side) {
  const strip = screen.queryByRole('list', { name: 'Fotos' });
  const root = strip?.parentElement ?? screen.getByRole('button', { name: ADD });
  const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & 4);
  return {
    buttons: strip
      ? within(root)
          .getAllByRole('button')
          .map((b) => b.getAttribute('aria-label'))
      : [root.textContent],
    big: strip ? !!within(root).queryByRole('img', { name: 'Foto von Montag' }) : false,
    neu: strip ? within(root).queryAllByText('Neu').length : 0,
    placed:
      before(screen.getByRole('button', { name: 'Montag, Name ändern' }), root) &&
      before(root, screen.getAllByText(side.firstCard)[0]!),
    canSave: !footer().disabled,
  };
}

/** Runs `steps` on both pages, each with a fresh database, and compares what they return. */
async function both<T>(steps: (side: Side) => Promise<T>): Promise<T> {
  const results: T[] = [];
  for (const side of [meal, training]) {
    db = new UserDb(`gpp-${uuidv7()}`);
    await db.photos.put({
      id: 'p0',
      bytes: new ArrayBuffer(3),
      type: 'image/jpeg',
      uploaded: 1,
      createdAt: 1,
    });
    await side.seed();
    results.push(await steps(side));
    cleanup();
    blocker.status = 'idle';
  }
  expect(results[1]).toEqual(results[0]);
  return results[0]!;
}

const open = async (side: Side) => {
  const view = render(<side.Page />);
  await screen.findByRole('button', { name: 'Montag, Name ändern' });
  return view;
};

describe('the photo area of a logged meal group and a logged training package', () => {
  it('shows, adds, removes; "Änderungen übernehmen" writes one list to every entry', async () => {
    const seen = await both(async (side) => {
      const view = await open(side);
      await shows(1);
      const start = area(side);
      await click(ADD);
      const sheet = screen.getByTestId('sheet').textContent;
      await click('Hinzufügen (1 Foto)');
      await shows(2, 1);
      const added = area(side);
      const waiting = await readDraftPhotos(db, side.photosKey());
      // Bytes plus type, never a Blob, and nothing in `photos` yet.
      const kept = waiting.map((p) => [Object.keys(p).sort(), p.bytes.byteLength, p.type]);
      const before = [await db.photos.count(), await side.lists()];
      await remove(2, 1);
      const again = area(side);
      await add(2, 1);
      await remove(1, 1, 1);
      const swapped = area(side);
      // The draft survives a reload.
      view.unmount();
      await open(side);
      await shows(1, 1);
      const reloaded = area(side);
      fireEvent.click(footer());
      await waitFor(async () => expect((await side.lists())[0]).not.toContain('p0'));
      const lists = await side.lists();
      const id = lists[0]![0]!;
      return {
        start,
        sheet,
        added,
        kept,
        before,
        again,
        swapped,
        reloaded,
        lists: lists.map((l) => l!.map((x) => (x === id ? 'new' : x))),
        upload: (await db.photos.get(id))!.uploaded,
        saved: await side.savedPhoto(),
        drafts: await db.kv.bulkGet([side.draftKey(), side.photosKey()]),
      };
    });
    expect(seen).toMatchObject({
      start: {
        buttons: ['Foto 1 anzeigen', 'Foto 1 entfernen', ADD],
        big: true,
        neu: 0,
        placed: true,
        canSave: false,
      },
      added: { neu: 1, canSave: true },
      kept: [[['at', 'bytes', 'type'], 1, 'image/jpeg']],
      before: [1, [['p0'], ['p0']]],
      swapped: { buttons: ['Foto 1 anzeigen', 'Foto 1 entfernen', ADD], neu: 1, canSave: true },
      lists: [['new'], ['new']],
      upload: 0,
      saved: 'p0',
      drafts: [undefined, undefined],
    });
    expect(seen.again).toEqual(seen.start);
    expect(seen.reloaded).toEqual(seen.swapped);
    expect(JSON.parse(seen.sheet!).slice(0, 2)).toEqual([4, 'Bis zu 5 Fotos insgesamt']);
  }, 40_000);

  it('an added photo alone offers „„…“ aktualisieren“; it replaces the photo of the saved thing', async () => {
    const seen = await both(async (side) => {
      const MENU = /^Aktionen für /;
      const offers = async () => {
        const rows = anatomy(await openMenu(screen.getByRole('banner'), MENU));
        await closeMenu();
        return rows.some((r) => r.text === '„Montag“ aktualisieren');
      };
      let view = await open(side);
      const parts = await side.savedParts();
      await shows(1);
      const start = await offers();
      await remove(1, 0);
      const removed = await offers();
      await act(async () => toasts.undo.at(-1)!.back());
      await shows(1);
      await add(2, 1);
      const waiting = await offers();
      // Taken over by the entry first: the saved thing keeps its photo, the item is still there.
      fireEvent.click(footer());
      await waitFor(async () => expect((await side.lists())[0]).toHaveLength(2));
      const kept = await side.savedPhoto();
      view.unmount();
      view = await open(side);
      await shows(2);
      const applied = await offers();
      await pickItem(MENU, '„Montag“ aktualisieren');
      const added = (await side.lists())[0]!.at(-1)!;
      await waitFor(async () => expect(await side.savedPhoto()).toBe(added));
      const same = (await side.savedParts()) === parts;
      view.unmount();
      await open(side);
      await shows(2);
      const done = await offers();
      // Another photo in the saved thing's own editor is no change of the logged one.
      const other = uuidv7();
      await side.changeSavedPhoto(other);
      await waitFor(() => expect(page.savedPhotoId).toBe(other));
      const newer = await offers();
      const lists = (await side.lists()).map((l) => l!.map((id) => (id === added ? 'new' : id)));
      return {
        start,
        removed,
        waiting,
        kept,
        applied,
        same,
        done,
        newer,
        lists,
        old: await db.photos.count(),
      };
    });
    expect(seen).toEqual({
      start: false,
      removed: false,
      waiting: true,
      kept: 'p0',
      applied: true,
      same: true,
      done: false,
      newer: false,
      lists: [
        ['p0', 'new'],
        ['p0', 'new'],
      ],
      old: 2,
    });
  }, 40_000);

  it('removing the last one writes an empty list that stays; the saved thing keeps its photo', async () => {
    const seen = await both(async (side) => {
      const view = await open(side);
      await shows(1);
      await remove(1, 0);
      const empty = area(side);
      fireEvent.click(footer());
      await waitFor(async () => expect(await side.lists()).toEqual([[], []]));
      view.unmount();
      await open(side);
      await shows(0);
      return { empty, after: area(side), saved: await side.savedPhoto(), photos: await db.photos.count() };
    });
    expect(seen).toEqual({
      empty: { buttons: [ADD], big: false, neu: 0, placed: true, canSave: true },
      after: { buttons: [ADD], big: false, neu: 0, placed: true, canSave: false },
      saved: 'p0',
      photos: 1,
    });
  });

  it('"Rückgängig" puts a stored and a new photo back at their places, with their bytes', async () => {
    const seen = await both(async (side) => {
      toasts.undo.length = 0;
      await open(side);
      await shows(1);
      const start = area(side);
      const undo = async (i: number, total: number, neu = 0) => {
        await act(async () => toasts.undo[i]!.back());
        await shows(total, neu);
      };
      // The stored one alone: the page is unchanged again.
      await remove(1, 0);
      const without = area(side);
      await undo(0, 1);
      const stored = area(side);
      // Two new ones; the first of them and the stored one go and come back the other way round.
      await add(2, 1);
      await add(3, 2);
      const before = await readDraftPhotos(db, side.photosKey());
      await remove(2, 2, 1);
      await remove(1, 1, 1);
      const one = area(side);
      await undo(1, 2, 2);
      await undo(2, 3, 2);
      const back = await readDraftPhotos(db, side.photosKey());
      return {
        start,
        without: [without.buttons, without.canSave],
        stored,
        one: one.neu,
        all: area(side),
        same: back.map((p) => p.at).join() === before.map((p) => p.at).join(),
        bytes: back.map((p) => [p.bytes.byteLength, p.type]),
        texts: toasts.undo.map((t) => t.text),
      };
    });
    expect(seen).toMatchObject({
      without: [[ADD], true],
      one: 1,
      all: { neu: 2, canSave: true },
      same: true,
      bytes: [
        [1, 'image/jpeg'],
        [1, 'image/jpeg'],
      ],
      texts: ['Foto entfernt', 'Foto entfernt', 'Foto entfernt'],
    });
    expect(seen.stored).toEqual(seen.start);
  });

  // One test per way to end: together they came close to the time limit on a busy machine.
  it.each([
    ['save', '[null,null]'],
    ['discard', '[null,null]'],
    ['leave', null],
  ] as const)('ending by "%s" closes the undo: no draft comes back', async (end, left) => {
    const seen = await both(async (side) => {
      toasts.undo.length = 0;
      const view = await open(side);
      await shows(1);
      await add(2, 1);
      await add(3, 2);
      await remove(2, 2, 1);
      await remove(1, 1, 1);
      const drafts = async () => JSON.stringify(await db.kv.bulkGet([side.draftKey(), side.photosKey()]));
      blocker.proceed.mockClear();
      if (end === 'save') {
        fireEvent.click(footer());
        await waitFor(async () => expect(await drafts()).toBe(left));
      }
      if (end === 'discard') {
        blocker.status = 'blocked';
        view.rerender(<side.Page />);
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: 'Verwerfen' }));
        blocker.status = 'idle';
        await waitFor(() => expect(blocker.proceed).toHaveBeenCalled());
      }
      if (end === 'leave') view.unmount();
      const kept = await drafts();
      // Not the toast of the save itself: that one takes the save back.
      const removals = toasts.undo.filter((t) => t.text === 'Foto entfernt');
      for (const t of removals) await act(async () => t.back());
      await flush();
      expect(await drafts()).toBe(kept);
      if (left !== null) expect(kept).toBe(left);
      return removals.map((t) => t.open);
    });
    expect(seen).toEqual([false, false]);
  });

  it('discarding leaves nothing behind', async () => {
    await both(async (side) => {
      const view = await open(side);
      await shows(1);
      await add(2, 1);
      await remove(1, 1, 1);
      blocker.status = 'blocked';
      view.rerender(<side.Page />);
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Verwerfen' }));
      await waitFor(() => expect(blocker.proceed).toHaveBeenCalled());
      blocker.proceed.mockClear();
      expect(await db.kv.bulkGet([side.draftKey(), side.photosKey()])).toEqual([undefined, undefined]);
      expect(await db.photos.count()).toBe(1);
      return side.lists();
    });
  });

  it('a draft with only an added photo meets a change from elsewhere: the banner, keep or reload', async () => {
    await both(async (side) => {
      // The draft of an older app version has no photo fields: read as "none removed".
      await side.oldDraft();
      await open(side);
      await shows(1);
      const start = area(side);
      await add(2, 1);
      await act(() => new Promise((r) => setTimeout(r, 5)));
      await act(async () => void (await side.elsewhere()));
      await click('Meine Änderungen behalten');
      // The form is mounted again on the new base and reads the waiting photo anew.
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull());
      await shows(2, 1);
      const kept = area(side);
      await act(() => new Promise((r) => setTimeout(r, 5)));
      await act(async () => void (await side.elsewhere()));
      await click('Neu laden');
      // The form is mounted again without the draft once the banner is gone (the waiting photo goes first).
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull());
      await shows(1);
      const reloaded = area(side);
      expect(await db.kv.bulkGet([side.draftKey(), side.photosKey()])).toEqual([undefined, undefined]);
      expect(kept.neu).toBe(1);
      expect(kept.canSave).toBe(true);
      expect(reloaded).toEqual(start);
      return { start, kept, reloaded };
    });
  });

  it('a draft of an older app version (a sum as its base) asks once when changed, else goes silently', async () => {
    await both(async (side) => {
      const makeOld = async (change: object) => {
        await side.oldDraft();
        const { value } = (await db.kv.get(side.draftKey()))!;
        await db.kv.put({
          key: side.draftKey(),
          value: { ...(value as object), baseUpdatedAt: 3e12, ...change },
        });
      };
      const banner = () => screen.queryByRole('button', { name: 'Neu laden' });
      await makeOld({});
      let view = await open(side);
      expect(banner()).toBeNull();
      expect(await db.kv.get(side.draftKey())).toBeUndefined();
      view.unmount();

      await makeOld({ name: 'Dienstag' });
      view = render(<side.Page />);
      await click('Meine Änderungen behalten');
      await waitFor(() => expect(banner()).toBeNull());
      view.unmount();
      render(<side.Page />);
      await screen.findByRole('button', { name: 'Dienstag, Name ändern' });
      expect(banner()).toBeNull();
      expect(footer().disabled).toBe(false);
    });
  });
});
