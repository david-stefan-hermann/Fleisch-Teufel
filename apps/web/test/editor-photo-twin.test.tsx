import { uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Blob as NodeBlob } from 'node:buffer';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { draftPhotoKey } from '@/db/mealDraft';
import { trainingDraftPhotoKey } from '@/db/trainingDraft';
import { deleteRecord, restoreRecord, saveRecord } from '@/db/write';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { TrainingLogView } from '@/features/exercise/TrainingLogView';
import { MealEditor } from '@/features/meals/MealEditor';
import { MealLogView } from '@/features/meals/MealLogView';
import { TrashPage } from '@/features/more/TrashPage';

/**
 * Twins (owner: "the same kind of thing looks and behaves the same"): the photo of a saved meal and the
 * photo of a saved training (plan `docs/plans/2026-12-anpinnen-wischen-suche.md`, D7, block 5).
 *
 * - The editors: the photo block is the first card of the page and one component of the library for both
 *   (`DraftPhoto`, on `RecordPhoto`; neither editor wires a photo card of its own); without a photo the tiles
 *   "Foto aufnehmen" and "Aus Mediathek", with one the photo "Foto von <Name>" with "Ändern" and the X. A
 *   pick is compressed and waits as bytes plus type in `kv` (`mealDraftPhoto:<id>` /
 *   `trainingDraftPhoto:<id>`), the draft says `pending` and "Speichern" lights up; the X drops it again
 *   (the page is unchanged); "Speichern" stores it in `photos` (waiting for upload) and names it on the
 *   record, and the draft keys are gone.
 * - The log views ("Meal eintragen", "Training eintragen"): the photo stands on top as the first card
 *   (`SavedPicture size="hero"`), right before the list ("Zutaten" / "Aktivitäten"); without a photo
 *   there is no hero.
 * - Deleting keeps the photo on the tombstone (the trash row shows it), restoring brings it back.
 *
 * Remaining differences, each with its reason:
 *
 * 1. A logged meal group can carry several photos (an analysis: plate, dessert, label), a saved meal and a
 *    saved training one; so the editors of saved things are twins, and the diary group editor's photo
 *    strip has no training counterpart: a logged training package has no photo field (adding one is a
 *    schema change the owner has not decided yet), so its page has no photo area. Both rows follow the one
 *    picture rule `groupPicture` (own photos, an empty list none; only without a list of its own the live
 *    saved thing's photo stands in).
 * 2. What is logged is logged: logging a saved meal copies its photo of that moment into the group's own
 *    list (`photoIds`, an empty list without one), so a later change of the meal's photo or its deletion
 *    leaves the logged day as it was; logged trainings carry no photo field, so for a package the saved
 *    training's current photo always stands in while that training exists (open).
 * 3. "Training eintragen" can save its changed activities as a new training (difference 2 of
 *    `saved-lists-twin.test.tsx`); that new training takes the photo along, as "Als neues Meal speichern"
 *    of a logged group takes the group's photo. "Meal eintragen" has no such action.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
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
  useBlocker: () => ({ status: 'idle' }),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
// Which draft keys the library's photo card was drawn for: both editors take the one `DraftPhoto`.
const photoCards = vi.hoisted(() => new Set<string>());
vi.mock('@/components/DraftPhoto', async (orig) => {
  const real = await orig<typeof import('@/components/DraftPhoto')>();
  return {
    ...real,
    DraftPhoto: (props: Parameters<typeof real.DraftPhoto>[0]) => {
      photoCards.add(props.draftKey);
      return <real.DraftPhoto {...props} />;
    },
  };
});
// jsdom has no canvas: the "compressed" image is three bytes of JPEG.
vi.mock('@/features/ai/image', async (orig) => ({
  ...(await orig<typeof import('@/features/ai/image')>()),
  compressImage: async () =>
    new NodeBlob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }) as unknown as Blob,
}));
const DAY = '2026-12-20';

let sessionDb: UserDb;
const ids = { meal: '', training: '' };
const activity = {
  typeKey: 'strength',
  typeName: 'Krafttraining',
  minutes: 30,
  intensity: 'moderate',
  note: null,
} as const;

async function saveMeal(photoId: string | null = null) {
  const id = ids.meal || uuidv7();
  await saveRecord(sessionDb, 'meals', {
    id,
    name: 'Beintag-Bowl',
    photoId,
    cookedGrams: null,
    items: [
      {
        foodId: 'bls:E',
        source: 'bls',
        name: 'Ei',
        brand: null,
        grams: 60,
        portionLabel: '1 g',
        portionGrams: 1,
        quantity: 60,
        per100: { ENERCC: 150 },
        nutrients: { ENERCC: 90 },
      },
    ],
  });
  return id;
}

beforeEach(async () => {
  sessionDb = new UserDb(`photo-twin-${uuidv7()}`);
  route.params = {};
  route.search = {};
  photoCards.clear();
  ids.meal = '';
  ids.meal = await saveMeal();
  ids.training = await saveTraining(sessionDb, { name: 'Beintag', items: [activity] });
  let n = 0;
  // jsdom has no object URLs.
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));

/** The page content's cards in order (the header is no card). */
const cards = () => [...document.querySelectorAll('main section')] as HTMLElement[];

/** The photo block of an editor, read from the screen. */
function photoBlock(name: string) {
  const card = cards()[0]!;
  const buttons = within(card)
    .queryAllByRole('button')
    .map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim());
  const photo = within(card).queryByRole('img', { name: `Foto von ${name}` });
  return { buttons, photo: photo?.tagName ?? null };
}

/** Bytes, not a Blob (WebKit breaks Blobs in records); the realm of the test's ArrayBuffer may differ. */
const isBytes = (x: unknown) => Object.prototype.toString.call(x) === '[object ArrayBuffer]';

const saveButton = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;

/**
 * Waits until the photo itself is drawn. The placeholder carries the same name ("Foto von <Name>") until
 * the object URL exists (it is created in an effect), so a role query alone can return the placeholder
 * `div` on a busy machine.
 */
async function photoShown(name: string) {
  await waitFor(() => expect(photoBlock(name).photo).toBe('IMG'));
}

async function pick() {
  const gallery = cards()[0]!.querySelectorAll<HTMLInputElement>('input[type=file]')[1]!;
  fireEvent.change(gallery, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
  await settle();
}

/** Runs the photo flow of one editor and returns what each step showed and stored. */
async function editorFlow(opts: {
  name: string;
  /** The key of the picked photo in `kv`. */
  kvKey: string;
  /** The `photoId` of the saved record. */
  savedPhotoId: () => Promise<string | null | undefined>;
}) {
  await screen.findByRole('button', { name: 'Foto aufnehmen' });
  const empty = photoBlock(opts.name);
  // The name is the page title (`NameTitle`, above the first card), no field in the page: the photo is the
  // first card.
  const nameInHead =
    !!within(screen.getByRole('main')).queryByRole('button', { name: /, Name ändern$/ }) &&
    !screen.queryByLabelText('Name');
  const cleanAtStart = saveButton().disabled;

  await pick();
  await photoShown(opts.name);
  const picked = photoBlock(opts.name);
  const stored = (await sessionDb.kv.get(opts.kvKey))?.value as { bytes: unknown; type: string } | undefined;
  const pending = {
    bytes: isBytes(stored?.bytes),
    type: stored?.type,
    dirty: !saveButton().disabled,
  };

  fireEvent.click(screen.getByRole('button', { name: 'Foto entfernen' }));
  await screen.findByRole('button', { name: 'Foto aufnehmen' });
  const removed = {
    block: photoBlock(opts.name),
    kv: (await sessionDb.kv.get(opts.kvKey)) ?? null,
    clean: saveButton().disabled,
  };

  await pick();
  await photoShown(opts.name);
  fireEvent.click(saveButton());
  // Wait for the save to land (the record names the photo, the draft photo left kv), not a fixed time.
  await waitFor(async () => {
    expect(await opts.savedPhotoId()).toBeTruthy();
    expect(await sessionDb.kv.get(opts.kvKey)).toBeUndefined();
  });
  const photoId = await opts.savedPhotoId();
  const photo = photoId ? await sessionDb.photos.get(photoId) : undefined;
  const saved = {
    named: !!photoId,
    photo: photo && { bytes: isBytes(photo.bytes), type: photo.type, uploaded: photo.uploaded },
    kv: (await sessionDb.kv.get(opts.kvKey)) ?? null,
  };
  return { empty, nameInHead, cleanAtStart, picked, pending, removed, saved };
}

describe('the meal editor and the training editor: one photo block', () => {
  it('first card, tiles, pick into the draft, remove, save into photos and the record', async () => {
    const m = render(<MealEditor meal={(await sessionDb.meals.get(ids.meal))!} />);
    const meal = await editorFlow({
      name: 'Beintag-Bowl',
      kvKey: draftPhotoKey(ids.meal),
      savedPhotoId: async () => (await sessionDb.meals.get(ids.meal))?.photoId,
    });
    m.unmount();

    route.params = { templateId: ids.training };
    render(<TrainingEditorPage />);
    const training = await editorFlow({
      name: 'Beintag',
      kvKey: trainingDraftPhotoKey(ids.training),
      savedPhotoId: async () => (await sessionDb.exerciseTemplates.get(ids.training))?.photoId,
    });

    const expected = {
      empty: { buttons: ['Foto aufnehmen', 'Aus Mediathek'], photo: null },
      nameInHead: true,
      cleanAtStart: true,
      picked: { buttons: ['Foto ändern', 'Foto entfernen'], photo: 'IMG' },
      pending: { bytes: true, type: 'image/jpeg', dirty: true },
      removed: {
        block: { buttons: ['Foto aufnehmen', 'Aus Mediathek'], photo: null },
        kv: null,
        clean: true,
      },
      saved: { named: true, photo: { bytes: true, type: 'image/jpeg', uploaded: 0 }, kv: null },
    };
    expect(meal).toEqual(expected);
    expect(training).toEqual(expected);
    // One component of the library drew both photo cards.
    expect([...photoCards].sort()).toEqual([`mealDraft:${ids.meal}`, `trainingDraft:${ids.training}`].sort());
    // Two editors, each through pick, remove, pick and save: longer than one plain test.
  }, 20_000);

  it('a saved photo shows with Ändern and the X; the X and Speichern remove it from the record', async () => {
    for (const id of ['mp', 'tp'])
      await sessionDb.photos.put({
        id,
        bytes: new ArrayBuffer(3),
        type: 'image/jpeg',
        uploaded: 1,
        createdAt: 1,
      });
    await saveMeal('mp');
    await saveTraining(sessionDb, { name: 'Beintag', items: [activity], photoId: 'tp' }, ids.training);

    const result = async (name: string, photoId: () => Promise<string | null | undefined>) => {
      await photoShown(name);
      const shown = photoBlock(name);
      fireEvent.click(screen.getByRole('button', { name: 'Foto entfernen' }));
      await screen.findByRole('button', { name: 'Foto aufnehmen' });
      const dirty = !saveButton().disabled;
      fireEvent.click(saveButton());
      await settle();
      return { shown, dirty, after: (await photoId()) ?? null };
    };

    const m = render(<MealEditor meal={(await sessionDb.meals.get(ids.meal))!} />);
    const meal = await result('Beintag-Bowl', async () => (await sessionDb.meals.get(ids.meal))?.photoId);
    m.unmount();
    route.params = { templateId: ids.training };
    render(<TrainingEditorPage />);
    const training = await result(
      'Beintag',
      async () => (await sessionDb.exerciseTemplates.get(ids.training))?.photoId,
    );

    const expected = {
      shown: { buttons: ['Foto ändern', 'Foto entfernen'], photo: 'IMG' },
      dirty: true,
      after: null,
    };
    expect(meal).toEqual(expected);
    expect(training).toEqual(expected);
  }, 20_000);
});

describe('"Meal eintragen" and "Training eintragen": the photo on top', () => {
  /** Where the hero stands: its card's index and the title of the card after it. */
  function hero(name: string) {
    const img = screen.queryByRole('img', { name: `Foto von ${name}` });
    const all = cards();
    const at = img ? all.indexOf(img.closest('section')!) : -1;
    return {
      at,
      tag: img?.tagName ?? null,
      // The card title's first word ("Aktivitäten" carries the duration as its subtitle).
      next: at >= 0 ? (all[at + 1]?.querySelector('h2')?.textContent?.split(' ')[0] ?? null) : null,
      alone: at >= 0 ? all[at]!.childElementCount === 1 : null,
    };
  }

  it('the first card, right before the list; none without a photo', async () => {
    for (const id of ['mp', 'tp'])
      await sessionDb.photos.put({
        id,
        bytes: new ArrayBuffer(3),
        type: 'image/jpeg',
        uploaded: 1,
        createdAt: 1,
      });

    const without = async () => {
      const m = render(
        <MealLogView meal={(await sessionDb.meals.get(ids.meal))!} date={DAY} mealIndex={0} />,
      );
      await screen.findByText('Zutaten');
      const meal = hero('Beintag-Bowl');
      m.unmount();
      const t = render(
        <TrainingLogView template={(await sessionDb.exerciseTemplates.get(ids.training))!} date={DAY} />,
      );
      await screen.findByText('Aktivitäten');
      const training = hero('Beintag');
      t.unmount();
      return { meal, training };
    };
    const none = { at: -1, tag: null, next: null, alone: null };
    expect(await without()).toEqual({ meal: none, training: none });

    await saveMeal('mp');
    await saveTraining(sessionDb, { name: 'Beintag', items: [activity], photoId: 'tp' }, ids.training);
    const m = render(<MealLogView meal={(await sessionDb.meals.get(ids.meal))!} date={DAY} mealIndex={0} />);
    await waitFor(() => expect(hero('Beintag-Bowl').tag).toBe('IMG'));
    const meal = hero('Beintag-Bowl');
    m.unmount();
    render(<TrainingLogView template={(await sessionDb.exerciseTemplates.get(ids.training))!} date={DAY} />);
    await waitFor(() => expect(hero('Beintag').tag).toBe('IMG'));
    const training = hero('Beintag');

    expect(meal).toEqual({ at: 0, tag: 'IMG', next: 'Zutaten', alone: true });
    expect(training).toEqual({ at: 0, tag: 'IMG', next: 'Aktivitäten', alone: true });
  });
});

describe('deleting, the trash and restoring keep the photo', () => {
  it('the tombstone keeps photoId, the trash row shows the picture, restoring brings it back', async () => {
    await saveMeal('mp');
    await saveTraining(sessionDb, { name: 'Beintag', items: [activity], photoId: 'tp' }, ids.training);
    await deleteRecord(sessionDb, 'meals', ids.meal);
    await deleteRecord(sessionDb, 'exerciseTemplates', ids.training);
    expect((await sessionDb.meals.get(ids.meal))?.photoId).toBe('mp');
    expect((await sessionDb.exerciseTemplates.get(ids.training))?.photoId).toBe('tp');

    render(<TrashPage />);
    // The trash rows name no picture (`alt=""` beside the title): the picture is the first thing of the row.
    const firstOf = async (title: string) => {
      const li = (await screen.findByText(title)).closest('li')!;
      const picture = li.querySelector('img, [aria-hidden=true].bg-muted');
      return !!picture && !!(picture.compareDocumentPosition(screen.getByText(title)) & 4);
    };
    expect({ meal: await firstOf('Beintag-Bowl'), training: await firstOf('Beintag') }).toEqual({
      meal: true,
      training: true,
    });

    await restoreRecord(sessionDb, 'meals', ids.meal);
    await restoreRecord(sessionDb, 'exerciseTemplates', ids.training);
    expect((await sessionDb.meals.get(ids.meal))?.photoId).toBe('mp');
    expect((await sessionDb.exerciseTemplates.get(ids.training))?.photoId).toBe('tp');
  });
});
