import { addDays, uuidv7, type ISODate, type MealItem } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SuggestionTile } from '@/components/SuggestionTile';
import { UserDb } from '@/db/dexie';
import { logItems, logTrainings, saveTraining } from '@/db/entries';
import { daySuggestions, logSuggestion, NEXT_MEAL_KEY, type MealSuggestion } from '@/db/suggestions';
import { trainingHistory } from '@/db/trainingSuggestions';
import { setPinned } from '@/db/pins';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { MealSuggestions } from '@/features/diary/MealSuggestions';
import { TrainingChip } from '@/features/exercise/TrainingChips';
import { TrainingSuggestions } from '@/features/exercise/TrainingSuggestions';

/*
 * The small picture of a "Zuletzt" tile, for a diary meal and its twin under the training card: it is the
 * first photo a tap would log at this moment (`loggedPhotoIds`, the one rule of `logItems` and
 * `logTrainings`), and there is none without a photo. A live saved meal or training gives its photo of
 * now, whatever the last logging had; any other meal group repeats the list of its last logging. Every case taps the tile and compares.
 */

vi.mock('@/app/session', () => ({ useDb: () => d }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(() => 0, { success: () => 0, error: () => 0, undo: () => 0, dismiss: () => 0 }),
  notifyCopied: () => 0,
}));

let d: UserDb;
beforeEach(() => {
  d = new UserDb(`sph-${uuidv7()}`);
  let n = 0;
  // jsdom has no object URLs.
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TODAY = '2026-12-02' as ISODate;
const YESTERDAY = addDays(TODAY, -1);

const item = (name: string): MealItem => ({
  foodId: `bls:${name}`,
  source: 'bls',
  name,
  brand: null,
  grams: 100,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 100,
  per100: { ENERCC: 100 },
  nutrients: { ENERCC: 100 },
});
const photo = (id: string) =>
  d.photos.put({ id, bytes: new ArrayBuffer(3), type: 'image/jpeg', uploaded: 1, createdAt: 1 });

async function bowl(photoId: string | null) {
  if (photoId) await photo(photoId);
  await saveRecord(d, 'meals', {
    id: 'bowl',
    name: 'Bowl',
    items: [item('Reis'), item('Huhn')],
    photoId,
    cookedGrams: null,
  });
}
const logBowl = (photoIds: string[] | null = null) =>
  logItems(d, [item('Reis'), item('Huhn')], { date: YESTERDAY, meal: 0 }, { mealId: 'bowl', photoIds });
/** An entry as an app before the rule wrote it: no list of its own. */
const forgetLists = async (ids: string[]) => {
  for (const id of ids) await patchRecord(d, 'foodEntries', id, { photoId: null, photoIds: null });
};

const tile = (name: RegExp) => screen.findByRole('button', { name });
const classes = (el: Element) => [...el.classList];
const picture = (button: HTMLElement) => button.querySelector('span.size-8');

/** The tile's photo, checked against what a tap on the rendered tile logs. */
async function mealTile(name: string): Promise<string | null> {
  const data = (await daySuggestions(d, TODAY)).get(NEXT_MEAL_KEY)!;
  const s = data.suggestions.find((x) => x.name === name)!;
  render(<MealSuggestions target={{ date: TODAY, meal: 0 }} mealName="Frühstück" data={data} empty />);
  const button = await tile(new RegExp(`^${name}, .*eintragen$`));
  expect(picture(button) !== null).toBe(s.photoId !== null);
  fireEvent.click(button);
  const logged = () =>
    d.foodEntries
      .where('date')
      .equals(TODAY)
      .filter((e) => !e.deleted)
      .toArray();
  await waitFor(async () => expect(await logged()).toHaveLength(s.items.length));
  for (const e of await logged()) {
    expect(e.photoIds?.[0] ?? null).toBe(s.photoId);
    expect(e.photoId).toBe(s.photoId);
    // A group of a saved meal always gets a list of its own, an empty one without a photo.
    if (s.mealId) expect(e.photoIds).toEqual(s.photoId ? [s.photoId] : []);
  }
  return s.photoId;
}
const setMealPhoto = async (photoId: string | null) => {
  if (photoId) await photo(photoId);
  await patchRecord(d, 'meals', 'bowl', { photoId });
};
const nextSuggestion = async () => (await daySuggestions(d, TODAY)).get(NEXT_MEAL_KEY)!.suggestions[0]!;

describe('the photo of a meal tile is the one a tap logs', () => {
  it('a saved meal with a photo', async () => {
    await bowl('mp');
    await logBowl();
    expect(await mealTile('Bowl')).toBe('mp');
  });

  it('a saved meal without a photo', async () => {
    await bowl(null);
    await logBowl();
    expect(await mealTile('Bowl')).toBeNull();
  });

  it('the meal’s photo of now, also when the last logging had none or others', async () => {
    await bowl('mp');
    await logBowl([]);
    expect((await nextSuggestion()).photoId).toBe('mp');
    await logBowl(['own1', 'own2']);
    expect(await mealTile('Bowl')).toBe('mp');
  });

  it.each([
    ['changed', 'mp', 'mp2'],
    ['removed', 'mp', null],
    ['added', null, 'mp2'],
  ])('a photo %s on the meal after logging counts; the logged entries stay', async (_, before, after) => {
    await bowl(before);
    const ids = await logBowl();
    const old = await d.foodEntries.bulkGet(ids);
    expect(old[0]!.photoIds).toEqual(before ? [before] : []);
    await setMealPhoto(after);
    expect(await mealTile('Bowl')).toBe(after);
    expect(await d.foodEntries.bulkGet(ids)).toEqual(old);
  });

  it('a photo changed between showing and tapping: the tap logs the new one', async () => {
    await bowl('mp');
    await logBowl();
    const s = await nextSuggestion();
    expect(s.photoId).toBe('mp');
    await setMealPhoto('mp2');
    const [first] = await logSuggestion(d, s, { date: TODAY, meal: 0 });
    expect(await d.foodEntries.get(first!)).toMatchObject({ photoId: 'mp2', photoIds: ['mp2'] });
  });

  it('a group without a list of its own: the meal’s photo of now, none once it was removed', async () => {
    await bowl('mp');
    await forgetLists(await logBowl());
    await setMealPhoto('mp2');
    expect((await nextSuggestion()).photoId).toBe('mp2');
    await setMealPhoto(null);
    expect(await mealTile('Bowl')).toBeNull();
  });

  it('a deleted meal: the photo of the last logging, not the meal’s last one', async () => {
    await bowl('mp');
    await logBowl();
    await setMealPhoto('mp2');
    await deleteRecord(d, 'meals', 'bowl');
    expect(await mealTile('Bowl')).toBe('mp');
  });

  it('a deleted meal and a group without a list: the photo the tombstone keeps', async () => {
    await bowl('mp');
    await forgetLists(await logBowl());
    await deleteRecord(d, 'meals', 'bowl');
    expect(await mealTile('Bowl')).toBe('mp');
  });

  it('a meal not on this device: the photo of the last logging', async () => {
    await bowl('mp');
    const ids = await logBowl();
    for (const id of ids) await patchRecord(d, 'foodEntries', id, { groupName: 'Bowl' });
    await d.meals.delete('bowl');
    expect(await mealTile('Bowl')).toBe('mp');
  });

  it('a named group with several photos shows the first; one without shows none', async () => {
    await photo('a');
    await photo('b');
    const log = (groupName: string, photoIds: string[] | null) =>
      logItems(d, [item('Nudeln')], { date: YESTERDAY, meal: 0 }, { groupName, photoIds });
    await log('Pasta', ['a', 'b']);
    await log('Salat', null);
    const list = (await daySuggestions(d, TODAY)).get(NEXT_MEAL_KEY)!.suggestions;
    expect(list.find((s) => s.name === 'Salat')!.photoId).toBeNull();
    expect(await mealTile('Pasta')).toBe('a');
  });

  it('a single food has none: logging it carries no photo', async () => {
    await logItems(d, [item('Banane')], { date: YESTERDAY, meal: 0 });
    expect(await mealTile('Banane')).toBeNull();
  });
});

const values = (typeKey: string, typeName: string) => ({
  typeKey,
  typeName,
  minutes: 30,
  intensity: 'moderate' as const,
  note: null,
});
const gym = async (photoId: string | null, pinned = false) => {
  if (photoId) await photo(photoId);
  await saveTraining(
    d,
    { name: 'Beintag', items: [values('running', 'Laufen'), values('cycling', 'Radfahren')], photoId },
    'gym',
  );
  if (pinned) await patchRecord(d, 'exerciseTemplates', 'gym', { pinned: true });
};
const run = (templateId: string | null) => ({
  typeKey: 'running',
  name: 'Laufen',
  minutes: 30,
  intensity: 'moderate' as const,
  met: 9.8,
  weightKg: 80,
  kcal: 300,
  note: null,
  templateId,
  ...(templateId && { group: templateId }),
});

/** Twin of `mealTile`. */
async function trainingTile(title: string): Promise<string | null> {
  const s = (await trainingHistory(d, TODAY)).suggestions.find((x) => x.title === title)!;
  render(<TrainingSuggestions date={TODAY} />);
  const button = await tile(new RegExp(`^${title}, .*eintragen$`));
  expect(picture(button) !== null).toBe(s.photoId !== null);
  fireEvent.click(button);
  const logged = () => d.exerciseEntries.where('date').equals(TODAY).toArray();
  await waitFor(async () => expect(await logged()).toHaveLength(s.items.length));
  for (const e of await logged()) expect(e.photoIds?.[0] ?? null).toBe(s.photoId);
  return s.photoId;
}

describe('the photo of a training tile is the one a tap logs', () => {
  it('a saved training with a photo, also after it was changed', async () => {
    await gym('tp');
    await logTrainings(d, YESTERDAY, [run('gym')]);
    await photo('tp2');
    await patchRecord(d, 'exerciseTemplates', 'gym', { photoId: 'tp2' });
    expect(await trainingTile('Beintag')).toBe('tp2');
  });

  it('a pinned one that was never logged', async () => {
    await gym('tp', true);
    expect(await trainingTile('Beintag')).toBe('tp');
  });

  it('without a photo, and with a removed one', async () => {
    await gym('tp');
    await logTrainings(d, YESTERDAY, [run('gym')]);
    await patchRecord(d, 'exerciseTemplates', 'gym', { photoId: null });
    expect(await trainingTile('Beintag')).toBeNull();
  });

  it('a deleted training counts for its sport, and a sport has none', async () => {
    await gym('tp');
    await logTrainings(d, YESTERDAY, [run('gym')]);
    await deleteRecord(d, 'exerciseTemplates', 'gym');
    const [s] = (await trainingHistory(d, TODAY)).suggestions;
    expect(s).toMatchObject({ templateId: null, photoId: null });
    expect(await trainingTile(s!.title)).toBeNull();
  });
});

describe('the tile', () => {
  const props = { title: 'Bowl', detail: '2 Zutaten · 200 kcal', onClick: () => {} };
  const group = (photoId: string | null): MealSuggestion => ({
    key: 'meal:bowl',
    kind: 'group',
    name: 'Bowl',
    brand: null,
    items: [item('Reis'), item('Huhn')],
    mealId: 'bowl',
    groupName: null,
    aiAnalysisId: null,
    photoIds: photoId ? [photoId] : [],
    photoId,
    pinned: false,
    saved: true,
    count: 1,
    score: 1,
    lastDate: YESTERDAY,
  });
  const renderMeal = (photoId: string | null) =>
    render(
      <MealSuggestions
        target={{ date: TODAY, meal: 0 }}
        mealName="Frühstück"
        data={{ suggestions: [group(photoId)], yesterday: null }}
        empty={false}
      />,
    );

  it('without a photo is what it was: two lines, no picture, no free space', () => {
    render(<SuggestionTile {...props} />);
    const button = screen.getByRole('button');
    expect([...button.children].map((c) => c.textContent)).toEqual(['Bowl', '2 Zutaten · 200 kcal']);
    expect(classes(button)).toEqual(
      expect.arrayContaining(['grid', 'h-11', 'max-w-48', 'content-center', 'px-3']),
    );
    cleanup();
    renderMeal(null);
    expect(screen.getByRole('button').children).toHaveLength(2);
  });

  it('with a photo keeps its height and accessible name; the picture says nothing', async () => {
    await photo('mp');
    renderMeal('mp');
    const button = screen.getByRole('button', { name: /^Bowl, 2.Zutaten · 200.kcal, eintragen$/ });
    expect(classes(button)).toContain('h-11');
    await waitFor(() => expect(button.querySelector('img')?.getAttribute('alt')).toBe(''));
    expect(within(button).queryByRole('img')).toBeNull();
  });

  it('a photo not on the device yet, or unreadable, is a quiet square of the same size', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    renderMeal('missing');
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const box = picture(screen.getByRole('button'))!;
    expect(classes(box)).toEqual(expect.arrayContaining(['size-8', 'shrink-0', 'bg-muted']));
    expect(box.children).toHaveLength(0);
    cleanup();

    await photo('bad');
    renderMeal('bad');
    const button = screen.getByRole('button');
    // The decode is tried twice (`PHOTO_DECODE_ATTEMPTS`).
    for (const url of ['blob:test/1', 'blob:test/2']) {
      await waitFor(() => expect(button.querySelector('img')?.getAttribute('src')).toBe(url));
      fireEvent.error(button.querySelector('img')!);
    }
    await waitFor(() => expect(button.querySelector('img')).toBeNull());
    // No placeholder sign in the square (the bookmark of the saved meal stands beside it).
    expect(picture(button)!.querySelector('svg')).toBeNull();
  });

  it('a training tile keeps check, pin and bookmark before its name, outside the picture', async () => {
    await photo('tp');
    for (const mark of [{ pressed: true }, { pinned: true, saved: true }, { saved: true }]) {
      render(<TrainingChip title="Beintag" detail="60 min" photoId="tp" onClick={() => {}} {...mark} />);
      const button = screen.getByRole('button', { name: /Beintag/ });
      const icon = button.querySelector('svg')!;
      expect(icon.nextElementSibling?.textContent).toBe('Beintag');
      expect(picture(button)!.contains(icon)).toBe(false);
      cleanup();
    }
  });
});

describe('the marks of a "Zuletzt" tile, the same for meals and trainings', () => {
  const mark = (button: HTMLElement) => button.querySelector('svg')?.classList.toString() ?? '';

  it('a saved meal carries the bookmark, pinned the pin; "Wie gestern" the history sign', async () => {
    await bowl(null);
    await logBowl();
    const render_ = async () => {
      const data = (await daySuggestions(d, TODAY)).get(NEXT_MEAL_KEY)!;
      render(<MealSuggestions target={{ date: TODAY, meal: 0 }} mealName="Frühstück" data={data} empty />);
    };
    await render_();
    expect(mark(await tile(/^Bowl, /))).toContain('lucide-bookmark');
    expect(mark(await tile(/^Wie gestern, /))).toContain('lucide-history');
    cleanup();
    await setPinned(d, { kind: 'meal', ref: 'bowl', name: 'Bowl' }, true);
    await render_();
    expect(mark(await tile(/^Bowl, /))).toContain('lucide-pin');
  });

  it('"Wie gestern" of a training tile carries the history sign too', () => {
    render(<TrainingChip title="Wie gestern" detail="1 Training" history onClick={() => {}} />);
    expect(mark(screen.getByRole('button'))).toContain('lucide-history');
  });
});
