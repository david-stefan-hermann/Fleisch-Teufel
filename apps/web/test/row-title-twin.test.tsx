import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { uuidv7 } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupRow, GroupRowBody } from '@/components/GroupRow';
import { IngredientCard } from '@/components/IngredientCard';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { namesHeld } from '@/components/MarqueeText';
import { RowTitle } from '@/components/RowTitle';
import { UserDb } from '@/db/dexie';
import { ExerciseRowBody } from '@/features/diary/ExerciseCard';
import { DiaryRowBody, EntryRowBody } from '@/features/diary/MealCard';
import { TrainingRow } from '@/features/exercise/TrainingRow';
import { markBeforeTitle } from './fixtures/pin-mark';

/**
 * Every list row of foods, meals, ingredients, sports, trainings and activities draws its name through
 * the one building block `RowTitle` (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`, B and C): the pin
 * mark fixed before the name and spoken after it, one line, a name too long for it runs (`MarqueeText`),
 * a name that fits stands still, `still` and reduced motion never run. The render part asks the same
 * questions of every row body; the source part fails when a page or component draws a row name or a pin
 * mark by hand.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`rowtitle-${uuidv7()}`);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LONG = 'Skyr Natur mit extra viel Eiweiß und ohne Zuckerzusatz';
const SHORT = 'Apfel';

/** jsdom has no layout: every marquee box is 100 px wide, its text 8 px per letter. */
function layout() {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return {
      width: this.classList.contains('marquee') ? 100 : (this.textContent ?? '').length * 8,
    } as DOMRect;
  });
}

async function renderInRouter(ui: ReactNode) {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
  await screen.findByTestId('rows');
}

const entry = (name: string) =>
  ({ name, brand: null, grams: 100, amount: 100, unit: 'g', nutrients: { ENERCC: 120 } }) as never;
const training = (name: string) =>
  ({ name, minutes: 30, intensity: 'moderate', note: null, kcal: 200 }) as never;

/** Every row body, with `name` and the pin on or off; `still` for the ones that offer it. */
const BODIES: [string, (name: string, pinned: boolean, still?: boolean) => ReactNode][] = [
  [
    'ItemRow',
    (name, pinned) => (
      <ItemList>
        <ItemRow title={name} pinned={pinned} to={{ to: '/' }} />
      </ItemList>
    ),
  ],
  [
    'GroupRow',
    (name, pinned) => (
      <ul>
        <li>
          <GroupRow
            id="g"
            to={{ to: '/' }}
            title={name}
            pinned={pinned}
            partsText="2 Zutaten"
            partsNoun="Zutaten"
            value={null}
            swipe={{}}
          >
            {null}
          </GroupRow>
        </li>
      </ul>
    ),
  ],
  [
    'GroupRowBody',
    (name, pinned, still) => (
      <GroupRowBody title={name} pinned={pinned} still={still} parts={null} value={null} />
    ),
  ],
  [
    'IngredientCard',
    (name, pinned) => (
      <IngredientCard name={name} pinned={pinned} kcal={120} onRemove={() => {}}>
        {null}
      </IngredientCard>
    ),
  ],
  [
    'TrainingRow',
    (name, pinned) => (
      <TrainingRow title={name} pinned={pinned} detail="30 Min." kcal={200} open={false} onToggle={() => {}}>
        {null}
      </TrainingRow>
    ),
  ],
  [
    'ExerciseRowBody',
    (name, pinned, still) => (
      <ExerciseRowBody entry={training(name)} title={name} sport={null} pinned={pinned} still={still} />
    ),
  ],
  [
    'EntryRowBody',
    (name, pinned, still) => <EntryRowBody entry={entry(name)} pinned={pinned} still={still} />,
  ],
  [
    'DiaryRowBody',
    (name, pinned, still) => (
      <DiaryRowBody name={name} pinned={pinned} still={still} detail="100 g" nutrients={{}} />
    ),
  ],
];

const STILL = new Set(['GroupRowBody', 'ExerciseRowBody', 'EntryRowBody', 'DiaryRowBody']);

describe('every row draws its name through RowTitle', () => {
  it.each(BODIES)(
    '%s: pin fixed before the name, spoken after it; a long name runs, once in the DOM',
    async (_, body) => {
      layout();
      await renderInRouter(<div data-testid="rows">{body(LONG, true)}</div>);
      const name = screen.getByText(LONG);
      const title = name.closest('[data-row-title]')!;
      expect(title).toBeTruthy();
      expect(markBeforeTitle(title.querySelector('[data-pin-mark]'), name)).toBe(true);
      // One line that runs: the copy is CSS text, the name is in the DOM once.
      const marquee = name.closest('.marquee')!;
      expect(marquee.hasAttribute('data-running')).toBe(true);
      expect(screen.getAllByText(LONG)).toHaveLength(1);
      // The pin mark is the only sign of the title (no second `PinMark` beside it).
      expect(document.querySelectorAll('[data-pin-mark]')).toHaveLength(1);
      // Accessible name of a row's link or button: the name first.
      const target = name.closest('a, button');
      if (target) expect(target.textContent!.startsWith(LONG)).toBe(true);
    },
  );

  it.each(BODIES)('%s: a name that fits stands still, no pin without pinned', async (_, body) => {
    layout();
    await renderInRouter(<div data-testid="rows">{body(SHORT, false)}</div>);
    const name = screen.getByText(SHORT);
    expect(name.closest('[data-row-title]')).toBeTruthy();
    expect(name.closest('.marquee')!.hasAttribute('data-running')).toBe(false);
    expect(document.querySelector('[data-pin-mark]')).toBeNull();
    expect(screen.queryByText(', angepinnt')).toBeNull();
  });

  it.each(BODIES.filter(([n]) => STILL.has(n)))('%s still (day image, drag): never runs', async (_, body) => {
    layout();
    await renderInRouter(<div data-testid="rows">{body(LONG, false, true)}</div>);
    const marquee = screen.getByText(LONG).closest('.marquee')!;
    expect(marquee.hasAttribute('data-running')).toBe(false);
    expect(marquee.hasAttribute('data-still')).toBe(true);
  });

  it.each(BODIES)('%s: reduced motion never runs', async (_, body) => {
    layout();
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    await renderInRouter(<div data-testid="rows">{body(LONG, false)}</div>);
    expect(screen.getByText(LONG).closest('.marquee')!.hasAttribute('data-running')).toBe(false);
  });

  it('a row being dragged (namesHeld): its running name stops at once and rests after the drop', async () => {
    layout();
    const row = (held: boolean) => (
      <div data-testid="rows">
        <namesHeld.Provider value={held}>
          <RowTitle text={LONG} />
        </namesHeld.Provider>
      </div>
    );
    const view = render(row(false));
    await act(async () => {});
    const marquee = () => screen.getByText(LONG).closest('.marquee')!;
    expect(marquee().hasAttribute('data-running')).toBe(true);
    act(() => view.rerender(row(true)));
    expect(marquee().hasAttribute('data-running')).toBe(false);
    act(() => view.rerender(row(false)));
    expect(marquee().hasAttribute('data-running')).toBe(false);
  });

  it('a row title does not run it again on a tap (the tap opens the row)', async () => {
    layout();
    await renderInRouter(
      <div data-testid="rows">
        <RowTitle text={LONG} />
      </div>,
    );
    const marquee = screen.getByText(LONG).closest('.marquee')!;
    const e = new Event('animationend', { bubbles: true });
    Object.defineProperty(e, 'animationName', { value: 'marquee-2' });
    act(() => void marquee.querySelector('.marquee-track')!.dispatchEvent(e));
    act(() => (screen.getByText(LONG) as HTMLElement).click());
    expect(marquee.hasAttribute('data-running')).toBe(false);
  });
});

/** Every `.ts`/`.tsx` file under `src`, relative to it. */
function sources(dir = join(__dirname, '../src')): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(f) ? [relative(join(__dirname, '../src'), p)] : [];
  });
}
const read = (f: string) => readFileSync(join(__dirname, '../src', f), 'utf8');

describe('no row draws its name or its pin mark by hand', () => {
  it('PinMark is drawn only by RowTitle (and shown alone in the gallery)', () => {
    const users = sources().filter((f) => /<PinMark\b/.test(read(f)));
    expect(users.sort()).toEqual(['components/RowTitle.tsx', 'features/design/DesignPage.tsx']);
  });

  it('the rows of the library and the diary take RowTitle', () => {
    for (const f of [
      'components/ItemRow.tsx',
      'components/GroupRow.tsx',
      'components/IngredientCard.tsx',
      'features/exercise/TrainingRow.tsx',
      'features/diary/ExerciseCard.tsx',
      'features/diary/MealCard.tsx',
      'features/diary/PendingAnalysisRow.tsx',
    ])
      expect(read(f), f).toMatch(/<RowTitle\b/);
  });

  /**
   * A hand-made row name: an element whose classes cut off one line in a medium or bold weight. What
   * still has it is no row name, each with its reason.
   */
  const NOT_ROW_NAMES: Record<string, string> = {
    'components/FullscreenOverlay.tsx': 'the title of the layer',
    'components/HeaderMealPicker.tsx': 'the meal of the header picker',
    'components/SuggestionTile.tsx': 'a tile of a suggestion row, not a list row',
    'components/AmountEditor.tsx': 'the unit of the amount wheel',
    'features/steps/StepsRow.tsx': 'the step count, a figure and no name',
    'components/MacroBars.tsx': 'the label of a macro bar',
    'app/AppBanners.tsx': 'the app name in the install banner',
  };
  it('no other file cuts off a name of its own in a row', () => {
    const handMade =
      /className="[^"]*\btruncate\b[^"]*\bfont-(medium|semibold)\b|className="[^"]*\bfont-(medium|semibold)\b[^"]*\btruncate\b/;
    const found = sources().filter(
      (f) => !f.startsWith('components/ui/') && f !== 'components/RowTitle.tsx' && handMade.test(read(f)),
    );
    expect(found.filter((f) => !(f in NOT_ROW_NAMES))).toEqual([]);
    // The list of exceptions only shrinks: an entry whose file no longer matches goes.
    expect(Object.keys(NOT_ROW_NAMES).filter((f) => !found.includes(f))).toEqual([]);
  });

  it('ItemRow has no wrapping title any more (a long name runs)', () => {
    expect(read('components/ItemRow.tsx')).not.toMatch(/wrapTitle|line-clamp/);
  });
});
