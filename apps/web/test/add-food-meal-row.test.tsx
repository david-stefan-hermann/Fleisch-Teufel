import { uuidv7, type Meal } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { MealRow } from '@/features/foods/AddFoodPage';

const sessionDb = new UserDb(`add-food-meal-row-${uuidv7()}`);
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
afterEach(() => cleanup());

function renderInRouter(ui: ReactNode) {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

const meal = {
  id: uuidv7(),
  name: 'Sonntagsfrühstück',
  items: [
    { name: 'Brötchen', nutrients: { ENERCC: 250 } },
    { name: 'Ei', nutrients: { ENERCC: 90 } },
  ],
  photoId: null,
} as unknown as Meal;

describe('a saved meal in the food search', () => {
  it('has no badge "Meal": its placeholder picture is the mark, named "Meal" for screen readers', async () => {
    renderInRouter(
      <ul>
        <MealRow meal={meal} search={{ date: '2026-12-19', meal: 0 }} />
      </ul>,
    );
    const link = await screen.findByRole('link', { name: /Sonntagsfrühstück/ });
    expect(link.getAttribute('href')).toContain(`/meals/${meal.id}`);
    // No visible word "Meal" in the row (the badge is gone).
    expect(screen.queryByText('Meal', { exact: true })).toBeNull();
    // The placeholder is the row's leading picture and carries the name.
    const picture = screen.getByRole('img', { name: 'Meal' });
    expect(link.closest('li')!.contains(picture)).toBe(true);
  });
});
