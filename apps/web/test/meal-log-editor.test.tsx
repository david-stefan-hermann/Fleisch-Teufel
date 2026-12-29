import { uuidv7, type Meal, type MealItem } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { readMealDraft } from '@/db/mealDraft';
import { addItemsToMealLog } from '@/db/mealLogDraft';
import { patchRecord, saveRecord } from '@/db/write';
import { MealEditor } from '@/features/meals/MealEditor';
import { MealPage } from '@/features/meals/MealPage';
import { openTarget, parseInto } from '@/lib/into';
import { writeLogVisit } from '@/lib/logVisit';
import { anatomy, headItem, openMenu } from './headMenu';
import { renameTo, shownName } from './rename';

/**
 * The two modes of the meal editor: "Eintragen" (`MealLogEditor`) keeps what is changed for this entry only, and
 * "Meal bearbeiten" (`MealEditor`) moves the cooked weight with the total amount. The records written are held in
 * `meal-log-draft.test.ts`, what "Meal eintragen" shares with "Training eintragen" in `log-views-twin.test.tsx`.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
type Next = { pathname: string; search: Record<string, unknown> };
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
  /** The key of the history entry the page stands on. */
  entry: 'a',
  blocker: { status: 'idle' as 'idle' | 'blocked', reset: vi.fn(), proceed: vi.fn() },
  shouldBlock: null as null | ((to: { next: Next }) => boolean),
  navigate: vi.fn(),
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => route.navigate,
  useParams: () => route.params,
  useSearch: () => route.search,
  useRouter: () => ({
    history: { length: 1, back: vi.fn(), go: vi.fn(), location: { state: {} } },
    // The way back to the diary never ends here: the page stays as it is while it runs.
    navigate: () => new Promise(() => {}),
  }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({
      location: {
        pathname: `/meals/${route.params.mealId}`,
        search: route.search,
        state: { __TSR_key: route.entry },
      },
    }),
  useBlocker: ({ shouldBlockFn }: { shouldBlockFn: typeof route.shouldBlock }) => {
    route.shouldBlock = shouldBlockFn;
    return route.blocker;
  },
}));
vi.mock('@/components/NotFoundPage', () => ({ NotFoundPage: () => <p>nicht gefunden</p> }));

const DAY = '2026-12-20';
const HOME: Next = { pathname: '/', search: {} };
const item = (name: string, grams: number, kcal: number): MealItem => ({
  foodId: `bls:${name}`,
  source: 'bls',
  name,
  brand: null,
  grams,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: grams,
  per100: { ENERCC: kcal },
  nutrients: { ENERCC: (kcal * grams) / 100 },
});

let sessionDb: UserDb;
let id: string;
let stored: Meal;
beforeEach(async () => {
  sessionDb = new UserDb(`meal-log-editor-${uuidv7()}`);
  sessionStorage.clear();
  vi.clearAllMocks();
  route.blocker.status = 'idle';
  route.shouldBlock = null;
  route.entry = 'a';
  id = uuidv7();
  await saveRecord(sessionDb, 'meals', {
    id,
    name: 'Bowl',
    photoId: null,
    cookedGrams: 500,
    items: [item('Reis', 200, 350), item('Speck', 100, 500)],
  });
  stored = (await sessionDb.meals.get(id))!;
  route.params = { mealId: id };
  route.search = { date: DAY, meal: 0 };
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
async function open() {
  const view = render(<MealPage />);
  await screen.findByRole('button', { name: 'Eintragen' });
  await settle();
  return view;
}
const removeItem = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: `${name} entfernen` }));
  await settle();
};
const ingredients = () =>
  [...screen.getByRole('main').querySelectorAll('button[aria-label$=" entfernen"]')].map((b) =>
    b.getAttribute('aria-label')!.replace(/ entfernen$/, ''),
  );
const portion = async (text: RegExp) => {
  fireEvent.click(within(screen.getByRole('group', { name: 'Gesamtmenge schnell wählen' })).getByText(text));
  await settle();
};
const asks = (next: Next) => route.shouldBlock!({ next });
const draftKeys = async () =>
  (await sessionDb.kv.toCollection().primaryKeys()).filter((k) => /Draft/.test(k));
const entries = () => sessionDb.foodEntries.toArray();
/** The `into` of "Zutat hinzufügen", as the page hands it to the search. */
const intoOf = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Zutat hinzufügen' }));
  const to = route.navigate.mock.calls.at(-1)![0] as { to: string; search: Record<string, unknown> };
  expect(to.to).toBe('/add');
  return { into: to.search.into as string, search: to.search };
};

describe('"Eintragen": the meal editor for one entry', () => {
  it('has the parts of the editor, not what only the saved meal has', async () => {
    await open();
    expect(ingredients()).toEqual(['Reis', 'Speck']);
    for (const name of ['Zutat hinzufügen', 'Foto aufnehmen']) screen.getByRole('button', { name });
    expect(screen.queryByRole('heading', { name: 'Rezept' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Als Lebensmittel speichern' })).toBeNull();
    const menu = await openMenu(screen.getByRole('banner'), /^Aktionen für /);
    await within(menu).findByText('Anpinnen');
    expect(anatomy(menu).map((i) => i.text)).toEqual(['Bearbeiten', 'Anpinnen']);
  });

  it('leaving asks after a change, not after a look or another portion', async () => {
    const view = await open();
    expect(asks(HOME)).toBe(false);
    await portion(/^50/);
    expect(asks(HOME)).toBe(false);
    await settle();
    // Nothing of an untouched page stays behind.
    expect(await draftKeys()).toEqual([]);
    view.unmount();

    route.entry = 'b';
    await open();
    await removeItem('Speck');
    expect(asks(HOME)).toBe(true);
    // The editor of the saved meal is another page: "Bearbeiten" leaves the entry.
    expect(asks({ pathname: `/meals/${id}`, search: { from: 'log' } })).toBe(true);
    // Another diary meal is this page, its own search comes back.
    expect(asks({ pathname: `/meals/${id}`, search: { date: DAY, dm: 'x' } })).toBe(false);
    const { into } = intoOf();
    expect(asks({ pathname: '/add', search: { into } })).toBe(false);
    expect(asks({ pathname: '/add', search: { into: `meal:${id}` } })).toBe(true);
    expect(asks({ pathname: '/add', search: {} })).toBe(true);
    // The same page for another meal is another page: these changes would be gone without a word.
    expect(asks({ pathname: `/meals/${uuidv7()}`, search: { date: DAY, meal: 0 } })).toBe(true);
  });

  it('logs once, also when the meal changed elsewhere and the form starts anew behind the tap', async () => {
    await open();
    await portion(/^50/);
    await act(async () => void (await patchRecord(sessionDb, 'meals', id, { name: 'Bowl neu' })));
    await screen.findByRole('button', { name: 'Neu laden' });
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await waitFor(async () => expect(await entries()).toHaveLength(2));
    await settle();
    // The page still shows until the diary is there: a second tap must not log the meal again.
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await settle();
    expect(await entries()).toHaveLength(2);
  });

  it('a page open for more than a day keeps the changes of its own visit on the way back', async () => {
    const visit = uuidv7(Date.now() - 25 * 60 * 60 * 1000);
    writeLogVisit(visit, route.entry);
    await addItemsToMealLog(sessionDb, id, visit, [item('Ei', 60, 150)]);
    await open();
    expect(ingredients()).toEqual(['Reis', 'Speck', 'Ei']);
    expect(await draftKeys()).toHaveLength(1);
  });

  it('opened again it starts from the meal; the same history entry (a reload) keeps the changes', async () => {
    const first = await open();
    await removeItem('Speck');
    first.unmount();

    const reloaded = await open();
    expect(ingredients()).toEqual(['Reis']);
    reloaded.unmount();

    route.entry = 'b';
    await open();
    expect(ingredients()).toEqual(['Reis', 'Speck']);
    expect(asks(HOME)).toBe(false);
  });

  it('an ingredient from the search lands in the entry, never in the meal or its editor', async () => {
    const view = await open();
    await portion(/^50/);
    const { into, search } = intoOf();
    const target = parseInto(into)!;
    if (target.kind !== 'log') throw new Error('not the entry');
    view.unmount();
    await addItemsToMealLog(sessionDb, target.mealId, target.visit, [item('Ei', 60, 150)]);
    // The search was opened by its address: it opens the page under a new history entry.
    const navigate = vi.fn();
    openTarget(navigate as never, target, DAY, 0, undefined);
    expect(navigate).toHaveBeenCalledWith(
      expect.objectContaining({ to: '/meals/$mealId', search: expect.objectContaining({ date: DAY }) }),
    );
    expect(search.date).toBe(DAY);
    route.entry = 'c';
    await open();
    expect(ingredients()).toEqual(['Reis', 'Speck', 'Ei']);
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await waitFor(async () => expect(await entries()).toHaveLength(3));
    expect((await entries()).map((e) => e.grams).sort((a, b) => a! - b!)).toEqual([50, 60, 100]);
    expect(await sessionDb.meals.toArray()).toEqual([stored]);
    expect(await readMealDraft(sessionDb, id)).toBeNull();
    await settle();
    expect(await draftKeys()).toEqual([]);
  });

  it('a renamed one is logged under its name, the meal keeps its own', async () => {
    await open();
    await renameTo('Bowl scharf');
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await waitFor(async () => expect(await entries()).toHaveLength(2));
    expect((await entries()).map((e) => [e.groupName, e.mealId])).toEqual([
      ['Bowl scharf', id],
      ['Bowl scharf', id],
    ]);
    expect(await sessionDb.meals.toArray()).toEqual([stored]);
  });

  it('the leave dialog logs or drops the changes', async () => {
    const view = await open();
    await removeItem('Speck');
    route.blocker.status = 'blocked';
    view.rerender(<MealPage />);
    let dialog = await screen.findByRole('dialog', { name: 'Änderungen verwerfen?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Verwerfen' }));
    await waitFor(() => expect(route.blocker.proceed).toHaveBeenCalledTimes(1));
    expect(await entries()).toEqual([]);
    expect(await draftKeys()).toEqual([]);
    view.unmount();

    route.blocker.status = 'idle';
    route.entry = 'b';
    const again = await open();
    await removeItem('Speck');
    route.blocker.status = 'blocked';
    again.rerender(<MealPage />);
    dialog = await screen.findByRole('dialog', { name: 'Änderungen verwerfen?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Eintragen' }));
    await waitFor(() => expect(route.blocker.proceed).toHaveBeenCalledTimes(2));
    expect((await entries()).map((e) => e.name)).toEqual(['Reis']);
    expect(await sessionDb.meals.toArray()).toEqual([stored]);
  });

  it('"Wiederherstellen" brings the missing ingredient back beside an added one', async () => {
    const view = await open();
    await removeItem('Reis');
    const { into } = intoOf();
    const target = parseInto(into)!;
    if (target.kind !== 'log') throw new Error('not the entry');
    view.unmount();
    await addItemsToMealLog(sessionDb, id, target.visit, [item('Ei', 60, 150)]);
    await open();
    expect(ingredients()).toEqual(['Speck', 'Ei']);
    fireEvent.click(await headItem('Wiederherstellen'));
    await waitFor(() => expect(ingredients()).toEqual(['Reis', 'Speck', 'Ei']));
  });

  it('a meal changed elsewhere is taken over untouched, and asks after a change or another portion', async () => {
    await open();
    await act(async () => void (await patchRecord(sessionDb, 'meals', id, { name: 'Bowl neu' })));
    await waitFor(async () => expect(await shownName()).toBe('Bowl neu'));
    expect(screen.queryByText(/geändert/)).toBeNull();
    await portion(/^50/);
    await act(async () => void (await patchRecord(sessionDb, 'meals', id, { name: 'Bowl drei' })));
    await screen.findByRole('button', { name: 'Neu laden' });
    // The page still logs what it shows.
    expect(await shownName()).toBe('Bowl neu');
  });

  it('without an ingredient there is nothing to log', async () => {
    await open();
    await removeItem('Reis');
    await removeItem('Speck');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Eintragen' }).disabled).toBe(true);
  });
});

describe('"Meal bearbeiten": the cooked weight follows the total amount', () => {
  const draft = () => readMealDraft(sessionDb, id);

  it('moves in proportion, also back and after a weight typed in between', async () => {
    render(<MealEditor meal={stored} />);
    await screen.findByRole('button', { name: 'Speichern' });
    await settle();
    await portion(/^50/);
    await waitFor(async () => expect((await draft())?.cookedGrams).toBe(250));
    expect((await draft())!.items.map((i) => i.grams)).toEqual([100, 50]);
    // Typed for the half: the whole weighs twice as much.
    const field = screen.getByLabelText('Gewicht nach dem Kochen (optional)');
    fireEvent.change(field, { target: { value: '300' } });
    fireEvent.blur(field);
    await waitFor(async () => expect((await draft())?.cookedGrams).toBe(300));
    await portion(/^100/);
    await waitFor(async () => expect((await draft())?.cookedGrams).toBe(600));
    expect((await draft())!.items.map((i) => i.grams)).toEqual([200, 100]);
  });

  it('stays empty when there is none', async () => {
    await patchRecord(sessionDb, 'meals', id, { cookedGrams: null });
    render(<MealEditor meal={(await sessionDb.meals.get(id))!} />);
    await screen.findByRole('button', { name: 'Speichern' });
    await settle();
    await portion(/^150/);
    await waitFor(async () => expect((await draft())!.items[0]!.grams).toBe(300));
    expect((await draft())!.cookedGrams).toBeNull();
  });
});
