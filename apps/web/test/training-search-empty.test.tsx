import { uuidv7 } from '@ft/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { TrainingSearchPage } from '@/features/exercise/TrainingSearchPage';

/** Every list of the training search says when it is empty, with the words of the food search (its twin). */

vi.mock('@/app/session', () => ({ useDb: () => db }));
const route = vi.hoisted(() => ({ search: {} as Record<string, unknown>, navigate: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => route.navigate,
  useSearch: () => route.search,
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));

let db: UserDb;
beforeEach(() => {
  db = new UserDb(`tse-${uuidv7()}`);
  route.navigate.mockClear();
});
afterEach(() => cleanup());

const open = (search: Record<string, unknown>) => {
  route.search = { date: '2026-12-20', ...search };
  render(<TrainingSearchPage />);
};

describe('the training search without a row to show', () => {
  it.each([
    ['frequent', 'Häufig'],
    ['recent', 'Kürzlich'],
  ])(
    'typed text without a hit under "%s" names the tab and offers "Überall suchen"',
    async (scope, label) => {
      open({ q: 'xyzzy', scope });
      expect(await screen.findByText(`Nichts in „${label}“ für „xyzzy“`)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Überall suchen' }));
      const change = route.navigate.mock.lastCall![0] as { search: (s: object) => object };
      expect(change.search({ q: 'xyzzy', scope })).toEqual({ q: 'xyzzy', scope: 'all' });
    },
  );

  it('typed text without a hit anywhere says so above "anlegen"', async () => {
    open({ q: 'xyzzy' });
    expect(await screen.findByText('Nichts gefunden für „xyzzy“')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Eigene Sportart „xyzzy“ anlegen' })).toBeTruthy();
  });

  it('"Kürzlich" and "Eigene" without text', async () => {
    open({ tab: 'recent' });
    expect(await screen.findByText('Noch keine Einträge')).toBeTruthy();
    cleanup();
    open({ tab: 'mine' });
    expect(await screen.findByText('Noch keine Trainings')).toBeTruthy();
    expect(screen.getByText('Noch keine eigenen Sportarten')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Neues Training' })).toBeTruthy();
  });

  it('typed text under "Eigene" shows only sections with a hit, else the way to an own sport', async () => {
    open({ tab: 'mine', q: 'xyzzy' });
    expect(await screen.findByText('Nichts Eigenes gefunden')).toBeTruthy();
    expect(screen.queryByText('Trainings')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Eigene Sportart anlegen' }));
    expect(((await screen.findByLabelText('Name')) as HTMLInputElement).value).toBe('xyzzy');
    cleanup();

    const item = { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, note: null } as const;
    await saveTraining(db, { name: 'Zirkel', items: [{ ...item, intensity: 'moderate' }] });
    open({ tab: 'mine', q: 'zirk' });
    expect(await screen.findByText('Zirkel')).toBeTruthy();
    expect(screen.queryByText('Eigene Sportarten')).toBeNull();
    expect(screen.queryByText('Nichts Eigenes gefunden')).toBeNull();
  });

  it('"Eigene" holds the saved trainings in a section with their count and "Neues Training"', async () => {
    const item = { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, note: null } as const;
    await saveTraining(db, { name: 'Zirkel', items: [{ ...item, intensity: 'moderate' }] });
    open({ tab: 'mine' });
    const head = await screen.findByRole('button', { name: 'Trainings (1)' });
    expect(head.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(head);
    expect(screen.queryByRole('button', { name: 'Neues Training' })).toBeNull();
    expect(screen.queryByText('Zirkel')).toBeNull();
    expect(screen.getByRole('button', { name: 'Eigene Sportart anlegen' })).toBeTruthy();
    localStorage.clear();
  });
});
