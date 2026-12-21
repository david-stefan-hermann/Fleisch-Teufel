import { uuidv7, type MealItem } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { TrainingLogView } from '@/features/exercise/TrainingLogView';
import { MealLogView } from '@/features/meals/MealLogView';
import { IconEdit, IconPinned } from '@/components/icons';
import { anatomy, headControls, lucideOf, openMenu, settledMenu } from './headMenu';

/**
 * Twins (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`, D1, E, F4): "Meal eintragen" and "Training
 * eintragen", the two pages that log a saved thing with parts left out for this entry only.
 *
 * - One head: one ⋯ with "Bearbeiten" and "Anpinnen" (plan 2026-12-koepfe-ein-menue, H1-e), no save item
 *   (the thing is saved; "Bearbeiten" changes it). "Meal eintragen" shows its diary meal left of it (H7).
 * - Restore: `IconRestore` in the head of "Zutaten" / "Aktivitäten", only while a part is left out (also
 *   on an emptied list). A tap brings every left out part back at its place, the total amount and the
 *   changed values of the kept parts stay, the removal toasts close and one undo toast says it;
 *   "Rückgängig" leaves them out again. No footnote „Ohne …“.
 * - The footer reads exactly "Eintragen" on both, also while disabled; a meal of 0 kcal with parts logs.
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
/** The controls of a card's head action box. */
const cardHead = (title: string) =>
  [...(card(title).querySelector('[data-section-action]')?.querySelectorAll('button') ?? [])].map((b) =>
    b.getAttribute('aria-label'),
  );
/** The names of the parts in the card, in order (the X names them). */
const parts = (title: string) =>
  within(card(title))
    .queryAllByRole('button', { name: /^„.*“ weglassen$/ })
    .map((b) => b.getAttribute('aria-label')!.replace(/^„(.*)“ weglassen$/, '$1'));
const leaveOut = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: `„${name}“ weglassen` }));

const VIEWS = {
  meal: {
    card: 'Zutaten',
    restore: 'Zutaten wiederherstellen',
    toast: 'Zutaten wiederhergestellt',
    names: ['Ei', 'Speck', 'Brot'],
    render: async () =>
      render(<MealLogView meal={(await sessionDb.meals.get(ids.meal))!} date={DAY} mealIndex={0} />),
    /** Sets the total amount to 150 % (a quick factor). */
    change: () =>
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Gesamtmenge schnell wählen' })).getByText(/^150/),
      ),
    changed: () => (document.getElementById('meal-scale')?.textContent ?? '').startsWith('150'),
  },
  training: {
    card: 'Aktivitäten',
    restore: 'Aktivitäten wiederherstellen',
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

  it('adding to a meal (`into`): no picker and no "Bearbeiten", the pin stays', async () => {
    render(
      <MealLogView
        meal={(await sessionDb.meals.get(ids.meal))!}
        date={DAY}
        mealIndex={0}
        into={{ kind: 'meal', mealId: 'other' }}
      />,
    );
    const header = await screen.findByRole('banner');
    await within(header).findByRole('button', { name: /^Aktionen für / });
    await settle();
    expect(headControls()).toEqual(['menu']);
    expect(anatomy(await openMenu(header, /^Aktionen für /)).map((i) => i.text)).toEqual(['Anpinnen']);
  });

  it('restore: hidden at first, after leaving out two it brings both back in order, the change stays', async () => {
    const seen: Record<string, unknown> = {};
    for (const [kind, v] of Object.entries(VIEWS)) {
      toasts.undo.length = 0;
      toasts.dismissed.length = 0;
      const view = await v.render();
      await waitFor(() => expect(parts(v.card)).toEqual(v.names));
      const before = cardHead(v.card);
      v.change();
      leaveOut(v.names[1]!);
      leaveOut(v.names[2]!);
      await settle();
      const out = { parts: parts(v.card), head: cardHead(v.card), noFootnote: !screen.queryByText(/^Ohne /) };
      fireEvent.click(within(card(v.card)).getByRole('button', { name: v.restore }));
      await settle();
      const back = {
        parts: parts(v.card),
        head: cardHead(v.card),
        changed: v.changed(),
        toasts: toasts.undo.map((t) => t.message),
        // Both removal toasts closed when the restore came.
        dismissed: ['undo-1', 'undo-2'].every((id) => toasts.dismissed.includes(id)),
      };
      act(() => toasts.undo.at(-1)!.onUndo());
      await settle();
      const undone = { parts: parts(v.card), head: cardHead(v.card), changed: v.changed() };
      seen[kind] = { before, out, back, undone };
      view.unmount();
    }
    const expected = (v: (typeof VIEWS)['meal' | 'training']) => ({
      before: [],
      out: { parts: [v.names[0]], head: [v.restore], noFootnote: true },
      back: {
        parts: v.names,
        head: [],
        changed: true,
        toasts: [`„${v.names[1]}“ entfernt`, `„${v.names[2]}“ entfernt`, v.toast],
        dismissed: true,
      },
      undone: { parts: [v.names[0]], head: [v.restore], changed: true },
    });
    expect(seen.meal).toEqual(expected(VIEWS.meal));
    expect(seen.training).toEqual(expected(VIEWS.training));
  });

  it('restore from an emptied list: everything back, the footer "Eintragen" waits and comes back', async () => {
    const seen: Record<string, unknown> = {};
    for (const [kind, v] of Object.entries(VIEWS)) {
      const view = await v.render();
      await waitFor(() => expect(parts(v.card)).toEqual(v.names));
      const ready = { label: footer().textContent, enabled: !footer().disabled };
      for (const name of v.names) leaveOut(name);
      await settle();
      const empty = {
        parts: parts(v.card),
        head: cardHead(v.card),
        label: footer().textContent,
        enabled: !footer().disabled,
      };
      fireEvent.click(within(card(v.card)).getByRole('button', { name: v.restore }));
      await settle();
      const back = { parts: parts(v.card), enabled: !footer().disabled };
      seen[kind] = { ready, empty, back };
      view.unmount();
    }
    const expected = (v: (typeof VIEWS)['meal' | 'training']) => ({
      ready: { label: 'Eintragen', enabled: true },
      empty: { parts: [], head: [v.restore], label: 'Eintragen', enabled: false },
      back: { parts: v.names, enabled: true },
    });
    expect(seen.meal).toEqual(expected(VIEWS.meal));
    expect(seen.training).toEqual(expected(VIEWS.training));
  });

  it('a meal of 0 kcal with parts logs', async () => {
    const meal = await saveMeal([item('Wasser', 0)]);
    render(<MealLogView meal={(await sessionDb.meals.get(meal))!} date={DAY} mealIndex={0} />);
    await waitFor(() => expect(parts('Zutaten')).toEqual(['Wasser']));
    expect(footer().textContent).toBe('Eintragen');
    expect(footer().disabled).toBe(false);
  });
});
