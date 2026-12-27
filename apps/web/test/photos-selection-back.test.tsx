import { uuidv7 } from '@ft/shared';
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveRecord } from '@/db/write';
import { PhotosPage } from '@/features/progress/photos/PhotosPage';
import { pickItem } from './headMenu';

/** "Fotos": back ends the selection first, by the head's arrow and by the browser alike. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/features/progress/photos/ProgressImage', () => ({ ProgressImage: () => null }));

beforeEach(async () => {
  db = new UserDb(`photos-back-${uuidv7()}`);
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  await saveRecord(db, 'progressPhotos', {
    id: uuidv7(),
    takenAt: '2026-11-28T07:42',
    date: '2026-11-28',
    takenAtSource: 'manual',
    pose: null,
    mediaId: uuidv7(),
    thumbId: uuidv7(),
    width: 100,
    height: 100,
    bytes: 100,
  });
});
afterEach(() => cleanup());

async function open() {
  // The browser's own history: only there back is something the page can hold up.
  window.history.pushState({}, '', '/progress');
  const root = createRootRoute();
  const page = (path: string, component: () => ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([
      page('/progress', () => <p>Fortschritt</p>),
      page('/progress/photos', PhotosPage),
      page('/progress/photos/$photoId', () => null),
    ]),
    history: createBrowserHistory(),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByText('Fortschritt');
  act(() => router.history.push('/progress/photos'));
  await screen.findByRole('button', { name: 'Aktionen für Fotos' });
  return router;
}
const select = () => pickItem('Aktionen für Fotos', 'Auswählen');
const box = () => screen.findByRole('checkbox', { name: /auswählen$/ });
const footer = () => screen.queryByRole('button', { name: /^Datum ändern/ });

it.each([
  ['the arrow', () => fireEvent.click(screen.getByRole('button', { name: 'Zurück' }))],
  ['the browser', (router: Awaited<ReturnType<typeof open>>) => act(() => router.history.back())],
])('%s ends the selection, the next time it leaves', async (_name, back) => {
  const router = await open();
  await select();
  fireEvent.click(await box());
  await screen.findByRole('button', { name: 'Datum ändern (1)' });
  back(router);
  await waitFor(() => expect(footer()).toBeNull());
  expect(router.state.location.pathname).toBe('/progress/photos');
  expect(screen.queryByRole('checkbox')).toBeNull();
  back(router);
  await waitFor(() => expect(router.state.location.pathname).toBe('/progress'));
});

it('with nothing chosen back leaves at once', async () => {
  const router = await open();
  await select();
  await box();
  act(() => router.history.back());
  await waitFor(() => expect(router.state.location.pathname).toBe('/progress'));
});
