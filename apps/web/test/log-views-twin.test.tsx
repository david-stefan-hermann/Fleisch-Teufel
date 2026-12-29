import { uuidv7, type MealItem } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { patchRecord, saveRecord } from '@/db/write';
import { useLiveQuery } from 'dexie-react-hooks';
import { TrainingLogView } from '@/features/exercise/TrainingLogView';
import { MealAddView } from '@/features/meals/MealAddView';
import { MealLogEditor } from '@/features/meals/MealLogEditor';
import { IconEdit, IconPinned } from '@/components/icons';
import {
  anatomy,
  closeMenu,
  headControls,
  headItem,
  lucideOf,
  openMenu,
  settledMenu,
  untilHeadItem,
} from './headMenu';

/**
 * Twins (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`, D1, E, F4): "Meal eintragen" and "Training
 * eintragen", the two pages that log a saved thing with parts left out for this entry only.
 *
 * - One head: one ⋯ with "Bearbeiten" and "Anpinnen" (plan 2026-12-koepfe-ein-menue, H1-e), no save item
 *   (the thing is saved; "Bearbeiten" changes it). "Meal eintragen" shows its diary meal left of it (H7).
 * - Restore: the item "Wiederherstellen" in the page's ⋯ (plan 2026-12-angleichung, C), only while a part is
 *   left out (also on an emptied list); the card head of "Zutaten" / "Aktivitäten" stays empty. A tap brings every left out part back at its place, the total amount and the
 *   changed values of the kept parts stay, the removal toasts close and one undo toast says it;
 *   "Rückgängig" leaves them out again. No footnote „Ohne …“.
 * - The footer reads exactly "Eintragen" on both, also while disabled; a meal of 0 kcal with parts logs.
 *
 * For now the two differ, on purpose: "Meal eintragen" is the meal editor in its second mode (`MealLogEditor`:
 * the name is renamed by a tap, ingredient cards with the red trash, "Zutat hinzufügen"), "Training eintragen"
 * still its own page (a plain title, a list of rows with the X). `DIFFERS` names it; it goes when the training
 * editor gets the same mode. What only the meal has by then is in `meal-log-editor.test.tsx`.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@tanstack/react-router', () => ({
  // A link as the DOM sees it (a menu item hands it its role and handlers); router props are left out.
  Link: ({
    children,
    to: _to,
    params: _params,
    search: _search,
    preload: _preload,
    ...rest
  }: Record<string, unknown> & { children?: ReactNode }) => (
    <a href="#" {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
  useSearch: () => ({}),
  useBlocker: () => ({ status: 'idle' }),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', search: {}, state: {} } }),
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
const toasts = vi.hoisted(() => ({
  undo: [] as { id: string; message: string; onUndo: () => void }[],
  dismissed: [] as (string | number)[],
}));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((...a: Parameters<typeof real.notify>) => real.notify(...a), real.notify, {
    undo: (message: string, onUndo: () => void) => {
      const id = `undo-${toasts.undo.length + 1}`;
      toasts.undo.push({ id, message, onUndo });
      return id;
    },
    dismiss: (id: string | number) => void toasts.dismissed.push(id),
  });
  return { ...real, notify };
});
const DAY = '2026-12-20';

let sessionDb: UserDb;
const ids = { meal: '', training: '' };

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

async function saveMeal(items: MealItem[]) {
  const id = uuidv7();
  await saveRecord(sessionDb, 'meals', { id, name: 'Frühstück', photoId: null, cookedGrams: null, items });
  return id;
}

beforeEach(async () => {
  sessionDb = new UserDb(`log-views-${uuidv7()}`);
  toasts.undo.length = 0;
  toasts.dismissed.length = 0;
  ids.meal = await saveMeal([item('Ei', 150), item('Speck', 500), item('Brot', 250)]);
  ids.training = await saveTraining(sessionDb, {
    name: 'Zirkel',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
      { typeKey: 'running', typeName: 'Laufen', minutes: 20, intensity: 'moderate', note: null },
      { typeKey: 'stretching', typeName: 'Dehnen', minutes: 10, intensity: 'moderate', note: null },
    ],
  });
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));
const footer = () => document.querySelector<HTMLButtonElement>('[data-page-footer] button')!;
const card = (title: string) =>
  // The training card's title carries its duration behind the name.
  screen.getByRole('heading', { name: new RegExp(`^${title}`) }).closest('section')!;
/** The controls of a card's head action box; ingredient cards have no common head. */
const cardHead = (title: string) =>
  title === DIFFERS.meal.card
    ? []
    : [...(card(title).querySelector('[data-section-action]')?.querySelectorAll('button') ?? [])].map((b) =>
        b.getAttribute('aria-label'),
      );
/**
 * The names of the parts in the card, in order (the X names them). By the label itself: a role query works out
 * the name of every button of the card, and these tests ask for the parts again and again.
 */
const parts = (title: string) =>
  title === DIFFERS.meal.card
    ? [...screen.getByRole('main').querySelectorAll('button[aria-label$=" entfernen"]')].map((b) =>
        b.getAttribute('aria-label')!.replace(/ entfernen$/, ''),
      )
    : [...card(title).querySelectorAll('button[aria-label$="“ weglassen"]')].map((b) =>
        b.getAttribute('aria-label')!.replace(/^„(.*)“ weglassen$/, '$1'),
      );
const leaveOut = (name: string) =>
  fireEvent.click(
    screen.getByRole('button', { name: new RegExp(`^(„${name}“ weglassen|${name} entfernen)$`) }),
  );

/** The words of the page's ⋯ items with the card head: restore lives in the ⋯, never in the card. */
const head = async (title: string) => {
  // One read per call (the page settled before): a settled read opens the menu twice or more.
  const items = anatomy(await openMenu(screen.getByRole('banner'), /^Aktionen für /)).map((i) => i.text);
  await closeMenu();
  return [...cardHead(title), ...items];
};
const restore = async () => fireEvent.click(await headItem('Wiederherstellen'));
const MENU = ['Bearbeiten', 'Anpinnen'];
const WITH_RESTORE = ['Wiederherstellen', ...MENU];

/** The passing difference of the two pages (see the head of this file). */
const DIFFERS = {
  meal: { card: 'Zutaten', title: 'NameTitle' },
  training: { card: 'Aktivitäten', title: 'RecordTitle' },
};

const VIEWS = {
  meal: {
    card: DIFFERS.meal.card,
    toast: 'Zutaten wiederhergestellt',
    names: ['Ei', 'Speck', 'Brot'],
    render: async () =>
      render(<MealLogEditor meal={(await sessionDb.meals.get(ids.meal))!} date={DAY} mealIndex={0} />),
    /** Sets the total amount to 150 % (a quick factor). */
    change: () =>
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Gesamtmenge schnell wählen' })).getByText(/^150/),
      ),
    changed: () => (document.getElementById('meal-scale')?.textContent ?? '').startsWith('150'),
  },
  training: {
    card: DIFFERS.training.card,
    toast: 'Aktivitäten wiederhergestellt',
    names: ['Krafttraining', 'Laufen / Joggen', 'Dehnen / Mobility'],
    render: async () =>
      render(
        <TrainingLogView template={(await sessionDb.exerciseTemplates.get(ids.training))!} date={DAY} />,
      ),
    /** Changes the duration of the open (first) activity for this entry. */
    change: () => fireEvent.change(screen.getByLabelText('Dauer'), { target: { value: '45' } }),
    changed: () => (screen.getByLabelText('Dauer') as HTMLInputElement).value === '45',
  },
};

/** The long tours run once per page, each with the time of a test of its own; both are held to one `expected`. */
const KINDS = ['meal', 'training'] as const;

describe('"Meal eintragen" and "Training eintragen": one head, one restore, one footer', () => {
  it('the head is one ⋯ ("Bearbeiten", "Anpinnen") on both, no save item; the meal shows its target', async () => {
    const heads: string[][] = [];
    const menus: ReturnType<typeof anatomy>[] = [];
    for (const [kind, v] of Object.entries(VIEWS)) {
      const view = await v.render();
      const header = await screen.findByRole('banner');
      await within(header).findByRole('button', { name: /^Aktionen für / });
      // "Meal eintragen" logs into a diary meal: its picker stands left of the menu (H7).
      if (kind === 'meal') await within(header).findByRole('button', { name: /^Mahlzeit: / });
      await untilHeadItem('Anpinnen');
      heads.push(headControls());
      menus.push(await settledMenu(header, /^Aktionen für /));
      view.unmount();
    }
    expect(heads).toEqual([['picker', 'menu'], ['menu']]);
    expect(menus[0]).toEqual([
      { kind: 'menuitem', text: 'Bearbeiten', icon: lucideOf(<IconEdit />), red: false, disabled: false },
      { kind: 'menuitem', text: 'Anpinnen', icon: lucideOf(<IconPinned />), red: false, disabled: false },
    ]);
    expect(menus[1]).toEqual(menus[0]);
  });

  it('the head says "Eintragen", the name stands on the page ground above everything, no day line', async () => {
    // The title is the first thing of the content: no day line (`DayNote`) above it any more.
    const seen: { head: string; title: string; first: boolean }[] = [];
    for (const [kind, v] of Object.entries(VIEWS)) {
      const view = await v.render();
      const header = await screen.findByRole('banner');
      const name =
        kind === 'meal'
          ? (await sessionDb.meals.get(ids.meal))!.name
          : (await sessionDb.exerciseTemplates.get(ids.training))!.name;
      const title = await screen.findByRole('heading', {
        level: 2,
        name: new RegExp(`^${name}(, Name ändern)?$`),
      });
      const main = screen.getByRole('main');
      seen.push({
        head: within(header).getByRole('heading', { level: 1 }).textContent!,
        title: !title.closest('[data-record-title]')
          ? 'other'
          : within(title).queryByRole('button')
            ? 'NameTitle'
            : 'RecordTitle',
        first: main.firstElementChild === title.closest('[data-record-title]'),
      });
      view.unmount();
    }
    expect(seen).toEqual([
      { head: 'Eintragen', title: DIFFERS.meal.title, first: true },
      { head: 'Eintragen', title: DIFFERS.training.title, first: true },
    ]);
  });

  it('the activities are a library list named after their card (the ingredients are cards of the editor)', async () => {
    const v = VIEWS.training;
    await v.render();
    const list = await screen.findByRole('list', { name: v.card });
    expect(within(list).getAllByRole('listitem')).toHaveLength(v.names.length);
  });

  it('adding to a meal (`into`): no picker and no "Bearbeiten", the pin stays', async () => {
    render(
      <MealAddView
        meal={(await sessionDb.meals.get(ids.meal))!}
        date={DAY}
        mealIndex={0}
        into={{ kind: 'meal', mealId: 'other' }}
      />,
    );
    const header = await screen.findByRole('banner');
    await untilHeadItem('Anpinnen');
    expect(headControls()).toEqual(['menu']);
    expect(anatomy(await openMenu(header, /^Aktionen für /)).map((i) => i.text)).toEqual(['Anpinnen']);
  });

  it.each(KINDS)(
    'restore: hidden at first, after leaving out two it brings both back in order, the change stays: %s',
    async (kind) => {
      const v = VIEWS[kind];
      toasts.undo.length = 0;
      toasts.dismissed.length = 0;
      const view = await v.render();
      await waitFor(() => expect(parts(v.card)).toEqual(v.names));
      // The pin comes with the live query, after the parts.
      await untilHeadItem('Anpinnen');
      const before = await head(v.card);
      v.change();
      leaveOut(v.names[1]!);
      leaveOut(v.names[2]!);
      await settle();
      const out = {
        parts: parts(v.card),
        head: await head(v.card),
        noFootnote: !screen.queryByText(/^Ohne /),
      };
      await restore();
      await settle();
      const back = {
        parts: parts(v.card),
        head: await head(v.card),
        changed: v.changed(),
        toasts: toasts.undo.map((t) => t.message),
        // Both removal toasts closed when the restore came.
        dismissed: ['undo-1', 'undo-2'].every((id) => toasts.dismissed.includes(id)),
      };
      act(() => toasts.undo.at(-1)!.onUndo());
      await settle();
      const undone = { parts: parts(v.card), head: await head(v.card), changed: v.changed() };
      const seen = { before, out, back, undone };
      view.unmount();
      const expected = {
        before: MENU,
        out: { parts: [v.names[0]], head: WITH_RESTORE, noFootnote: true },
        back: {
          parts: v.names,
          head: MENU,
          changed: true,
          toasts: [`„${v.names[1]}“ entfernt`, `„${v.names[2]}“ entfernt`, v.toast],
          dismissed: true,
        },
        undone: { parts: [v.names[0]], head: WITH_RESTORE, changed: true },
      };
      expect(seen).toEqual(expected);
    },
  );

  it.each(KINDS)(
    'restore from an emptied list: everything back, the footer "Eintragen" waits and comes back: %s',
    async (kind) => {
      const v = VIEWS[kind];
      const view = await v.render();
      await waitFor(() => expect(parts(v.card)).toEqual(v.names));
      const ready = { label: footer().textContent, enabled: !footer().disabled };
      for (const name of v.names) leaveOut(name);
      await settle();
      const empty = {
        parts: parts(v.card),
        head: await head(v.card),
        label: footer().textContent,
        enabled: !footer().disabled,
      };
      await restore();
      await settle();
      const back = { parts: parts(v.card), enabled: !footer().disabled };
      const seen = { ready, empty, back };
      view.unmount();
      const expected = {
        ready: { label: 'Eintragen', enabled: true },
        empty: { parts: [], head: WITH_RESTORE, label: 'Eintragen', enabled: false },
        back: { parts: v.names, enabled: true },
      };
      expect(seen).toEqual(expected);
    },
  );

  it('a meal of 0 kcal with parts logs', async () => {
    const meal = await saveMeal([item('Wasser', 0)]);
    render(<MealLogEditor meal={(await sessionDb.meals.get(meal))!} date={DAY} mealIndex={0} />);
    await waitFor(() => expect(parts('Zutaten')).toEqual(['Wasser']));
    expect(footer().textContent).toBe('Eintragen');
    expect(footer().disabled).toBe(false);
  });

  it('logging: one toast „„Name“ eingetragen“ with "Rückgängig", then "1× eingetragen · Zuletzt …" on top of both', async () => {
    const seen: Record<string, unknown> = {};
    for (const [kind, v] of Object.entries(VIEWS)) {
      toasts.undo.length = 0;
      let view = await v.render();
      await waitFor(() => expect(parts(v.card)).toEqual(v.names));
      const metaBefore = screen.queryByText(/× eingetragen$/);
      await act(async () => fireEvent.click(footer()));
      await waitFor(() => expect(toasts.undo).toHaveLength(1));
      const toast = toasts.undo[0]!.message;
      view.unmount();
      view = await v.render();
      const badge = await screen.findByText('1× eingetragen');
      const meta = badge.closest('[data-page-meta]') ?? badge.parentElement!.parentElement!;
      seen[kind] = {
        metaBefore: !!metaBefore,
        toast: /^„(Frühstück|Zirkel)“ eingetragen$/.test(toast),
        last: /Zuletzt/.test(meta.textContent ?? ''),
        badge: badge.className,
      };
      view.unmount();
    }
    expect(seen.meal).toEqual({ metaBefore: false, toast: true, last: true, badge: expect.any(String) });
    expect(seen.training).toEqual(seen.meal);
  });

  it('a change on another device: taken over while untouched, after a change the banner asks', async () => {
    function LiveMeal() {
      const meal = useLiveQuery(() => sessionDb.meals.get(ids.meal), []);
      return meal ? <MealLogEditor meal={meal} date={DAY} mealIndex={0} /> : null;
    }
    function LiveTraining() {
      const t = useLiveQuery(() => sessionDb.exerciseTemplates.get(ids.training), []);
      return t ? <TrainingLogView template={t} date={DAY} /> : null;
    }
    // Drops the last part of the saved thing (then the last two), as another device would.
    const cut = {
      meal: async (n: number) => {
        const m = (await sessionDb.meals.get(ids.meal))!;
        await patchRecord(sessionDb, 'meals', ids.meal, { items: m.items.slice(0, 3 - n) });
      },
      training: async (n: number) => {
        const t = (await sessionDb.exerciseTemplates.get(ids.training))!;
        await patchRecord(sessionDb, 'exerciseTemplates', ids.training, {
          extraItems: (t.extraItems ?? []).slice(0, 2 - n),
        });
      },
    };
    const banner = () => !!screen.queryByRole('button', { name: 'Neu laden' });
    const seen: Record<string, unknown> = {};
    for (const [kind, v] of Object.entries(VIEWS)) {
      const view = render(kind === 'meal' ? <LiveMeal /> : <LiveTraining />);
      await waitFor(() => expect(parts(v.card)).toEqual(v.names));
      await act(() => cut[kind as 'meal' | 'training'](1));
      // The live query brings the change after the write: waited for, not slept for.
      await waitFor(() => expect(parts(v.card)).toEqual(v.names.slice(0, 2)));
      const untouched = { parts: parts(v.card), banner: banner() };
      leaveOut(v.names[0]!);
      await act(() => cut[kind as 'meal' | 'training'](2));
      await waitFor(() => expect(banner()).toBe(true));
      const touched = { parts: parts(v.card), banner: banner() };
      fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
      await settle();
      const reloaded = { parts: parts(v.card), banner: banner() };
      seen[kind] = { untouched, touched, reloaded };
      view.unmount();
    }
    const expected = (v: (typeof VIEWS)['meal' | 'training']) => ({
      untouched: { parts: v.names.slice(0, 2), banner: false },
      touched: { parts: [v.names[1]], banner: true },
      reloaded: { parts: [v.names[0]], banner: false },
    });
    expect(seen.training).toEqual(expected(VIEWS.training));
    expect(seen.meal).toEqual(expected(VIEWS.meal));
  });
});
