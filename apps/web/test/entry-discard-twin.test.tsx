import { stepsValues, trainingKcal, uuidv7 } from '@ft/shared';
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  type RouterHistory,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { prepareMealTarget } from '@/db/diaryMeals';
import { logFoodEntry, logQuickEntry, logTrainings } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { SportPage } from '@/features/exercise/SportPage';
import { FoodLogPage } from '@/features/foods/FoodLogPage';
import { QuickAddPage } from '@/features/foods/QuickAddPage';
import { StepsPage } from '@/features/steps/StepsPage';
import { headItem } from './headMenu';

/**
 * The pages of one stored diary entry are twins: `/entry`, `/quick-add`, `/exercise-entry` and `/steps/<day>`
 * ask "Änderungen verwerfen?" before a change is lost, as the group and package pages do, whichever way back is
 * taken. With the real router and browser history: only they show that a blocked "back" stays on the page.
 */

vi.mock('@/app/session', () => ({
  useDb: () => db,
  useSession: () => ({ db, sync }),
  useSessionContext: () => ({ serverInfo: null }),
}));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, { success: () => 0, error: () => 0, undo: () => 0, dismiss: () => {} });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

const sync = { getState: () => syncState, subscribe: () => () => {} };
const syncState = { status: 'idle', pending: 0 };

const DAY = '2026-12-18';
const TITLE = 'Änderungen verwerfen?';
let db: UserDb;
let history: RouterHistory;
let router: ReturnType<typeof makeRouter>;

function makeRouter() {
  const root = createRootRoute({ component: Outlet });
  const authed = createRoute({ getParentRoute: () => root, id: 'authed', component: Outlet });
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => authed, path, component });
  return createRouter({
    history,
    routeTree: root.addChildren([
      authed.addChildren([
        page('/', () => <p>Tagebuch</p>),
        page('/entry/$entryId', FoodLogPage),
        page('/food/$foodId', FoodLogPage),
        page('/quick-add', QuickAddPage),
        page('/exercise-entry/$entryId', SportPage),
        page('/sport/$typeKey', SportPage),
        page('/steps/$date', StepsPage),
        page('/custom-food/$id', () => <p>Lebensmittel-Editor</p>),
      ]),
    ]),
  });
}

const ids = { food: '', entry: '', quick: '', training: '' };
beforeEach(async () => {
  db = new UserDb(`entry-discard-${uuidv7()}`);
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  sessionStorage.clear();
  ids.food = uuidv7();
  await saveRecord(db, 'customFoods', {
    id: ids.food,
    name: 'Proteinriegel',
    brand: null,
    barcode: null,
    unit: 'g',
    nutrients: { ENERCC: 400 },
    portions: [],
  });
  const at = (h: string) => Date.parse(`${DAY}T${h}:00:00`);
  const breakfast = await prepareMealTarget(db, { date: DAY, meal: 0, dm: 'new' }, at('08'));
  ids.entry = await logFoodEntry(
    db,
    {
      foodId: ids.food,
      source: 'custom',
      name: 'Proteinriegel',
      brand: null,
      grams: 60,
      portionLabel: '1 g',
      portionGrams: 1,
      quantity: 60,
      per100: { ENERCC: 400 },
      nutrients: { ENERCC: 240 },
      meal: 0,
      mealId: null,
      aiAnalysisId: null,
    },
    DAY,
    breakfast,
  );
  const lunch = await prepareMealTarget(db, { date: DAY, meal: 1, dm: 'new' }, at('13'));
  ids.quick = await logQuickEntry(
    db,
    DAY,
    { meal: 1, text: 'Kaffee', kcal: 40, proteinG: null, carbsG: null, fatG: null },
    lunch,
  );
  [ids.training] = (await logTrainings(db, DAY, [
    {
      typeKey: 'running',
      name: 'Laufen',
      minutes: 30,
      intensity: 'moderate',
      met: 8,
      weightKg: 80,
      kcal: trainingKcal(8, 80, 30),
      note: null,
    },
  ])) as [string];
  const steps = stepsValues({ steps: 8000, distanceM: 6000, weightKg: 80 });
  await saveRecord(db, 'exerciseEntries', {
    ...(await db.exerciseEntries.get(ids.training))!,
    id: `s:${DAY}`,
    typeKey: 'steps',
    name: 'Schritte',
    steps: 8000,
    ...steps,
    weightKg: 80,
  });
});
afterEach(() => {
  cleanup();
  history.destroy();
});

/** Opens a page from the diary, as a tap on its row does. */
async function open(href: string) {
  window.history.replaceState(null, '', '/');
  history = createBrowserHistory();
  router = makeRouter();
  render(<RouterProvider router={router as never} />);
  await screen.findByText('Tagebuch');
  await act(async () => router.history.push(href));
}
const settle = () => act(async () => new Promise((r) => setTimeout(r, 80)));
const path = () => window.location.pathname;
const question = () => screen.queryByRole('dialog', { name: TITLE });
const answer = async (name: string) => {
  const dialog = await screen.findByRole('dialog', { name: TITLE });
  await act(async () => fireEvent.click(within(dialog).getByRole('button', { name })));
};
const atDiary = () => screen.findByText('Tagebuch');
const type = async (label: string, value: string) => {
  const field = await screen.findByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

const ways = {
  Kopfpfeil: () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Zurück' }))),
  'Browser-Zurück': () => act(async () => window.history.back()),
};

interface Twin {
  href: () => string;
  /** The field that is changed: its label, what it holds, another value, how the record then reads. */
  field: string;
  was: string;
  next: string;
  stored: () => Promise<unknown>;
  before: unknown;
  after: unknown;
}
const twins: Record<string, Twin> = {
  '/entry': {
    href: () => `/entry/${ids.entry}`,
    field: 'Menge',
    was: '60',
    next: '80',
    stored: async () => (await db.foodEntries.get(ids.entry))?.quantity,
    before: 60,
    after: 80,
  },
  '/quick-add': {
    href: () => `/quick-add?entryId=${ids.quick}`,
    field: 'Kalorien',
    was: '40',
    next: '55',
    stored: async () => (await db.foodEntries.get(ids.quick))?.nutrients.ENERCC,
    before: 40,
    after: 55,
  },
  '/exercise-entry': {
    href: () => `/exercise-entry/${ids.training}`,
    field: 'Dauer',
    was: '30',
    next: '45',
    stored: async () => (await db.exerciseEntries.get(ids.training))?.minutes,
    before: 30,
    after: 45,
  },
  '/steps': {
    href: () => `/steps/${DAY}`,
    field: 'Verbrauch',
    was: String(stepsValues({ steps: 8000, distanceM: 6000, weightKg: 80 }).kcal),
    next: '333',
    stored: async () => (await db.exerciseEntries.get(`s:${DAY}`))?.kcal,
    before: stepsValues({ steps: 8000, distanceM: 6000, weightKg: 80 }).kcal,
    after: 333,
  },
};

describe.each(Object.entries(twins))('%s asks before a change is lost', (_name, t) => {
  it.each(Object.entries(ways))('%s: keeps editing, discards', async (_way, back) => {
    await open(t.href());
    await type(t.field, t.next);
    const here = path();
    await back();
    await answer('Weiter bearbeiten');
    await waitFor(() => expect(question()).toBeNull());
    expect(path()).toBe(here);
    expect((screen.getByLabelText(t.field) as HTMLInputElement).value).toBe(t.next);
    await back();
    await answer('Verwerfen');
    await atDiary();
    expect(await t.stored()).toBe(t.before);
  });

  it('"Übernehmen" saves and leaves', async () => {
    await open(t.href());
    await type(t.field, t.next);
    await ways['Browser-Zurück']();
    await answer('Übernehmen');
    await atDiary();
    expect(await t.stored()).toBe(t.after);
  });

  it.each(Object.entries(ways))(
    '%s: untouched, or put back to what it was: no question',
    async (_w, back) => {
      await open(t.href());
      await screen.findByLabelText(t.field);
      await back();
      await atDiary();
      cleanup();
      history.destroy();

      await open(t.href());
      await type(t.field, t.next);
      await type(t.field, t.was);
      await back();
      await atDiary();
      expect(question()).toBeNull();
    },
  );

  it('the footer and deleting leave without a question', async () => {
    await open(t.href());
    await type(t.field, t.next);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' })));
    await atDiary();
    expect(question()).toBeNull();
    expect(await t.stored()).toBe(t.after);
    cleanup();
    history.destroy();

    await open(t.href());
    await type(t.field, '20');
    const trash = screen.queryByRole('button', { name: 'Schritte löschen' });
    const del = trash ?? (await headItem('Eintrag löschen'));
    await act(async () => fireEvent.click(del));
    await atDiary();
    expect(question()).toBeNull();
  });

  it('a refused value counts as a change, but cannot be taken over', async () => {
    await open(t.href());
    await type(t.field, '');
    await ways['Browser-Zurück']();
    const dialog = await screen.findByRole('dialog', { name: TITLE });
    const save = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Übernehmen' });
    expect(save.disabled).toBe(true);
    await answer('Verwerfen');
    await atDiary();
  });
});

describe('what counts as leaving with a change', () => {
  const pick = async (name: RegExp) => {
    const trigger = await screen.findByRole('button', { name: /^Mahlzeit: / });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    const item = await screen.findByRole('menuitemcheckbox', { name });
    await act(async () => fireEvent.click(item));
  };

  it.each(['/entry', '/quick-add'])(
    '%s: another diary meal is a change, its own again is none',
    async (p) => {
      const own = p === '/entry' ? /^Frühstück/ : /^Mittagessen/;
      const other = p === '/entry' ? /^Mittagessen/ : /^Frühstück/;
      await open(twins[p]!.href());
      await pick(other);
      await ways['Browser-Zurück']();
      await answer('Weiter bearbeiten');
      await waitFor(() => expect(question()).toBeNull());
      await pick(own);
      await ways['Browser-Zurück']();
      await atDiary();
      expect(question()).toBeNull();
    },
  );

  it('"Bearbeiten" of the own food does not ask; amount and meal are back afterwards and still a change', async () => {
    await open(twins['/entry']!.href());
    await type('Menge', '80');
    await pick(/^Mittagessen/);
    const edit = await headItem('Bearbeiten');
    await act(async () => fireEvent.click(edit));
    await screen.findByText('Lebensmittel-Editor');
    expect(question()).toBeNull();
    await ways['Browser-Zurück']();
    expect((await screen.findByLabelText<HTMLInputElement>('Menge')).value).toBe('80');
    await screen.findByRole('button', { name: /^Mahlzeit: Mittagessen/ });
    await ways['Browser-Zurück']();
    await answer('Verwerfen');
    await atDiary();
  });

  it('logging something new never asks', async () => {
    await open(`/food/${ids.food}?date=${DAY}`);
    await type('Menge', '80');
    await ways['Browser-Zurück']();
    await atDiary();
    cleanup();
    history.destroy();
    await open(`/sport/running?date=${DAY}`);
    await type('Dauer', '45');
    await ways['Browser-Zurück']();
    await atDiary();
    await settle();
    expect(question()).toBeNull();
  });

  it('a training: the note and the computed kcal instead of typed ones are changes', async () => {
    await db.exerciseEntries.update(ids.training, { kcal: 999 });
    await open(twins['/exercise-entry']!.href());
    const computed = await screen.findByRole('button', { name: /^Berechneten Wert verwenden/ });
    await act(async () => fireEvent.click(computed));
    await ways['Browser-Zurück']();
    await answer('Weiter bearbeiten');
    await waitFor(() => expect(question()).toBeNull());
    await type('Verbrauch', '999');
    await type('Notiz (optional)', 'Intervalle');
    await ways['Browser-Zurück']();
    await answer('Weiter bearbeiten');
    await waitFor(() => expect(question()).toBeNull());
    await type('Notiz (optional)', '');
    await ways['Browser-Zurück']();
    await atDiary();
  });
});

describe('pinning keeps what was changed, and does not save it', () => {
  const pin = async () => {
    const item = await headItem('Anpinnen');
    await act(async () => fireEvent.click(item));
    await waitFor(async () => expect((await db.pins.toArray()).filter((p) => !p.deleted)).toHaveLength(1));
    await settle();
  };
  const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
  const stillUnsaved = async () => {
    expect(question()).toBeNull();
    await ways['Browser-Zurück']();
    await answer('Weiter bearbeiten');
    await waitFor(() => expect(question()).toBeNull());
  };
  /** An AI estimate: no food yet, so pinning makes an own food of it and attaches the entry. */
  const estimate = () => db.foodEntries.update(ids.entry, { foodId: null, source: 'ai', name: 'Gulasch' });

  it.each(['/entry', '/quick-add', '/exercise-entry'])('%s', async (p) => {
    const t = twins[p]!;
    await open(t.href());
    await type(t.field, t.next);
    const here = path();
    await pin();
    expect(path()).toBe(here);
    expect(value(t.field)).toBe(t.next);
    expect(await t.stored()).toBe(t.before);
    await stillUnsaved();
    await ways['Browser-Zurück']();
    await answer('Übernehmen');
    await atDiary();
    expect(await t.stored()).toBe(t.after);
  });

  it('/entry of an AI estimate (the own food is created)', async () => {
    await estimate();
    await open(twins['/entry']!.href());
    await type('Menge', '80');
    await pin();
    await waitFor(async () => expect((await db.foodEntries.get(ids.entry))?.foodId).toBeTruthy());
    await settle();
    const { foodId } = (await db.foodEntries.get(ids.entry))!;
    expect(value('Menge')).toBe('80');
    expect((await db.foodEntries.get(ids.entry))?.quantity).toBe(60);
    await stillUnsaved();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' })));
    await atDiary();
    expect(await db.foodEntries.get(ids.entry)).toMatchObject({ quantity: 80, foodId });
  });

  it('/quick-add: saved afterwards, the entry stays with the pinned food', async () => {
    await open(twins['/quick-add']!.href());
    await type('Kalorien', '55');
    await pin();
    const { foodId } = (await db.foodEntries.get(ids.quick))!;
    expect(foodId).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' })));
    await atDiary();
    expect(await db.foodEntries.get(ids.quick)).toMatchObject({
      source: 'custom',
      foodId,
      name: 'Kaffee',
      quantity: 1,
      grams: 100,
      per100: { ENERCC: 55 },
      nutrients: { ENERCC: 55 },
    });
    expect((await db.customFoods.get(foodId!))?.nutrients.ENERCC).toBe(40);
  });

  it('an untouched quick entry goes to its food page', async () => {
    await open(twins['/quick-add']!.href());
    await screen.findByLabelText('Kalorien');
    await pin();
    await waitFor(() => expect(path()).toBe(`/entry/${ids.quick}`));
    await screen.findByLabelText('Menge');
    await ways['Browser-Zurück']();
    await atDiary();
    expect(question()).toBeNull();
  });
});

describe('"Änderungen übernehmen" waits for a change', () => {
  const footer = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Änderungen übernehmen' });

  it.each(Object.entries(twins))('%s', async (_name, t) => {
    await open(t.href());
    await screen.findByLabelText(t.field);
    expect(footer().disabled).toBe(true);
    await type(t.field, t.next);
    expect(footer().disabled).toBe(false);
    await type(t.field, t.was);
    expect(footer().disabled).toBe(true);
  });

  it.each([`/food/`, `/sport/running`])('logging something new is possible at once: %s', async (href) => {
    await open(`${href}${href === '/food/' ? ids.food : ''}?date=${DAY}`);
    const log = await screen.findByRole<HTMLButtonElement>('button', { name: 'Eintragen' });
    expect(log.disabled).toBe(false);
  });
});

describe('titles of the entry pages', () => {
  it('"Eintrag bearbeiten" on the quick entry', async () => {
    await open(twins['/quick-add']!.href());
    await screen.findByRole('heading', { level: 1, name: 'Eintrag bearbeiten' });
  });
  it.each(['/entry/x', '/quick-add?entryId=x', '/exercise-entry/x'])('%s: "Eintrag"', async (href) => {
    await open(href);
    await screen.findByText('Eintrag nicht gefunden');
    screen.getByRole('heading', { level: 1, name: 'Eintrag' });
  });
});
