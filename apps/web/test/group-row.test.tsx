import { uuidv7, type FoodEntry } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupPart, GroupRow, GroupRowBody } from '@/components/GroupRow';
import { UserDb } from '@/db/dexie';
import { DiaryRows } from '@/features/diary/MealCard';
import { readExpanded } from '@/lib/expandedGroups';

/** The library's group row (`GroupRow`, `GroupPart`, `GroupRowBody`) and the diary's meal group row on it. */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useFeatures: () => ({ bolus: false }) }));
let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`s-${uuidv7()}`);
  sessionStorage.clear();
});
afterEach(cleanup);

async function renderInRouter(ui: () => ReactNode) {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: ui });
  const group = createRoute({ getParentRoute: () => root, path: '/meals', component: () => 'Gruppenseite' });
  const part = createRoute({
    getParentRoute: () => root,
    path: '/entry/$entryId',
    component: () => 'Teilseite',
  });
  const router = createRouter({
    routeTree: root.addChildren([page, group, part]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const result = render(<RouterProvider router={router} />);
  await router.load();
  return { ...result, router };
}

function Bowl({
  id = 'g1',
  pinned,
  leading,
  wrapHead,
}: {
  id?: string;
  pinned?: boolean;
  leading?: ReactNode;
  wrapHead?: (head: ReactNode) => ReactNode;
}) {
  return (
    <ul>
      <li>
        <GroupRow
          id={id}
          to={{ to: '/meals' }}
          title="Bowl"
          leading={leading}
          titleIcon={<span role="img" aria-label="Meal" />}
          pinned={pinned}
          partsText="2 Zutaten"
          partsNoun="Zutaten"
          value={<span>520</span>}
          swipe={{
            deleteLabel: 'Bowl löschen',
            onDelete: () => {},
            onCopy: () => {},
            copyLabel: '„Bowl“ kopieren',
          }}
          wrapHead={wrapHead}
        >
          {['Reis', 'Huhn'].map((n) => (
            <GroupPart
              key={n}
              to={{ to: '/entry/$entryId', params: { entryId: n } }}
              swipe={{ onCopy: () => {}, copyLabel: `„${n}“ kopieren` }}
            >
              <span>{n}</span>
            </GroupPart>
          ))}
        </GroupRow>
      </li>
    </ul>
  );
}

describe('GroupRow', () => {
  it('has one link (the title, to the group page) and one toggle that controls the parts list', async () => {
    await renderInRouter(() => <Bowl />);
    const link = await screen.findByRole('link', { name: 'Bowl' });
    expect(link.getAttribute('href')).toBe('/meals');
    expect(link.className).toContain('after:inset-0');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    const toggle = screen.getByRole('button', { name: '2 Zutaten von Bowl' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe('group-items-g1');
    expect(toggle.textContent).toBe('2 Zutaten');
    expect(screen.queryByRole('list', { name: 'Zutaten von Bowl' })).toBeNull();
  });

  it('a tap on the title opens the page and does not expand', async () => {
    const { router } = await renderInRouter(() => <Bowl />);
    fireEvent.click(await screen.findByRole('link', { name: 'Bowl' }));
    await screen.findByText('Gruppenseite');
    expect(router.state.location.pathname).toBe('/meals');
    expect(readExpanded().has('g1')).toBe(false);
  });

  it('the toggle opens and closes the labelled parts list without following the link', async () => {
    const { router } = await renderInRouter(() => <Bowl />);
    const toggle = await screen.findByRole('button', { name: '2 Zutaten von Bowl' });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const list = screen.getByRole('list', { name: 'Zutaten von Bowl' });
    expect(list.id).toBe('group-items-g1');
    // Safari drops the list role of a `ul` without bullets.
    expect(list.getAttribute('role')).toBe('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(router.state.location.pathname).toBe('/');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: 'Zutaten von Bowl' })).toBeNull();
    expect(router.state.location.pathname).toBe('/');
  });

  it('remembers the open state per id across a remount (session)', async () => {
    const first = await renderInRouter(() => <Bowl />);
    fireEvent.click(await screen.findByRole('button', { name: '2 Zutaten von Bowl' }));
    first.unmount();
    expect(readExpanded()).toEqual(new Set(['g1']));

    await renderInRouter(() => (
      <>
        <Bowl />
        <Bowl id="g2" />
      </>
    ));
    const toggles = await screen.findAllByRole('button', { name: '2 Zutaten von Bowl' });
    expect(toggles.map((t) => t.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
    expect(toggles[1]!.getAttribute('aria-controls')).toBe('group-items-g2');
  });

  it('shows the pin mark only when pinned, and the title sign only without a picture', async () => {
    const plain = await renderInRouter(() => <Bowl />);
    await screen.findByRole('link', { name: 'Bowl' });
    expect(screen.queryByRole('img', { name: 'angepinnt' })).toBeNull();
    expect(screen.getByRole('img', { name: 'Meal' })).toBeTruthy();
    plain.unmount();

    await renderInRouter(() => <Bowl pinned leading={<span data-testid="picture" />} />);
    await screen.findByRole('link', { name: 'Bowl' });
    expect(screen.getByRole('img', { name: 'angepinnt' })).toBeTruthy();
    expect(screen.getByTestId('picture')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Meal' })).toBeNull();
  });

  it('wrapHead wraps the head and not the opened parts', async () => {
    await renderInRouter(() => <Bowl wrapHead={(head) => <div data-testid="wrap">{head}</div>} />);
    fireEvent.click(await screen.findByRole('button', { name: '2 Zutaten von Bowl' }));
    const wrap = screen.getByTestId('wrap');
    expect(wrap.contains(screen.getByRole('link', { name: 'Bowl' }))).toBe(true);
    expect(wrap.contains(screen.getByRole('list', { name: 'Zutaten von Bowl' }))).toBe(false);
  });

  it('passes the swipe props to SwipeRow (the hidden copy buttons of head and parts)', async () => {
    await renderInRouter(() => <Bowl />);
    fireEvent.click(await screen.findByRole('button', { name: '2 Zutaten von Bowl' }));
    expect(screen.getByRole('button', { name: '„Bowl“ kopieren' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '„Reis“ kopieren' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '„Huhn“ kopieren' })).toBeTruthy();
  });

  it('GroupPart links its body to the part page as a sub row', async () => {
    await renderInRouter(() => <Bowl />);
    fireEvent.click(await screen.findByRole('button', { name: '2 Zutaten von Bowl' }));
    const part = screen.getByRole('link', { name: 'Reis' });
    expect(part.getAttribute('href')).toBe('/entry/Reis');
    // 48 px, indented under the title, 14 px.
    for (const c of ['min-h-12', 'pl-10', 'text-sm']) expect(part.className.split(' ')).toContain(c);
    expect(part.closest('li')!.parentElement).toBe(screen.getByRole('list', { name: 'Zutaten von Bowl' }));
  });
});

describe('GroupRowBody', () => {
  it('draws the anatomy without link or toggle', () => {
    render(
      <div>
        <GroupRowBody
          title="Bowl"
          titleIcon={<span role="img" aria-label="Meal" />}
          parts="3 Zutaten"
          value="520"
        />
      </div>,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Bowl')).toBeTruthy();
    expect(screen.getByText('3 Zutaten')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Meal' })).toBeTruthy();
  });
});

describe('the diary meal group row on GroupRow', () => {
  const DATE = '2026-11-19';
  const mk = (id: string, name: string, over: Partial<FoodEntry> = {}) =>
    ({
      id,
      date: DATE,
      meal: 1,
      loggedAt: 1,
      foodId: null,
      source: 'bls',
      name,
      brand: null,
      grams: 100,
      portionLabel: null,
      portionGrams: null,
      quantity: 1,
      per100: null,
      nutrients: { ENERCC: 100 },
      groupId: 'g1',
      groupName: 'Bowl',
      mealId: null,
      photoId: null,
      photoIds: null,
      updatedAt: 1,
      deleted: false,
      ...over,
    }) as unknown as FoodEntry;
  const entries = [mk('a', 'Reis', { source: 'ai' }), mk('b', 'Huhn'), mk('c', 'Soße', { source: 'quick' })];

  it('keeps names, roles and links: title to the group editor, toggle for the ingredients', async () => {
    const { router } = await renderInRouter(() => (
      <DiaryRows entries={entries} date={DATE} meal={1} mealId="m1" />
    ));
    const link = await screen.findByRole('link', { name: 'Bowl' });
    expect(link.getAttribute('href')).toBe(`/diary-group/g1?date=${DATE}`);
    expect(screen.getByRole('img', { name: 'aus Foto' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '„Bowl“ kopieren' })).toBeTruthy();
    expect(document.querySelector('button[aria-label="Bowl löschen"]')).toBeTruthy();
    const toggle = screen.getByRole('button', { name: /^3\sZutaten von Bowl$/ });
    expect(toggle.getAttribute('aria-controls')).toBe('group-items-g1');

    fireEvent.click(toggle);
    expect(router.state.location.pathname).toBe('/');
    const list = screen.getByRole('list', { name: 'Zutaten von Bowl' });
    expect(within(list).getByRole('link', { name: /Reis/ }).getAttribute('href')).toBe('/entry/a');
    expect(within(list).getByRole('link', { name: /Soße/ }).getAttribute('href')).toContain('/quick-add');
    expect(within(list).getByRole('button', { name: '„Huhn“ kopieren' })).toBeTruthy();
    expect(list.querySelector('button[aria-label="Huhn löschen"]')).toBeTruthy();
    expect(readExpanded().has('g1')).toBe(true);
  });
});
