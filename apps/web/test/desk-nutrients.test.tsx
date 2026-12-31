import { uuidv7 } from '@ft/shared';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PeriodProvider, usePeriod, type PeriodState } from '@/components/desktop/period';
import { UserDb } from '@/db/dexie';
import { DeskDataProvider } from '@/features/desktop/data/deskData';
import { NutrientsPage } from '@/features/desktop/nutrients/NutrientsPage';
import { NO_VALUE } from '@/lib/format';
import { food, goalFrom, settingsOf } from './desk-records';

/* The page "Nährstoffe": from which days its figures are. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
const TODAY = '2026-12-06';
let period: PeriodState;
function Grab() {
  const p = usePeriod();
  useLayoutEffect(() => {
    period = p;
  });
  return null;
}
async function open(entries: ReturnType<typeof food>[]) {
  await db.settings.put(settingsOf());
  await db.goals.put(goalFrom('2026-11-20', 2000));
  await db.foodEntries.bulkPut(entries);
  render(
    <PeriodProvider firstDay="2026-11-20" today={TODAY}>
      <Grab />
      <DeskDataProvider>
        <NutrientsPage />
      </DeskDataProvider>
    </PeriodProvider>,
  );
  await screen.findByRole('table', { name: 'Nährstoffe' });
  act(() => period.setKey('7'));
}
const row = (name: string) => screen.getByRole('row', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 14, 20) });
  db = new UserDb(`t-${uuidv7()}`);
  localStorage.clear();
  history.replaceState(null, '');
  window.scrollTo = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await new Promise((r) => setTimeout(r, 0));
});

it('without a complete day it shows the targets and the mean of the days with entries, and says so', async () => {
  await open([food(1, '2026-12-02', 0, 600), food(2, '2026-12-03', 0, 1000)]);
  expect(row('Kalorien').textContent).toContain('800');
  expect(row('Kalorien').textContent).toContain('2.000');
  expect(row('Vitamin C').textContent).toContain('110');
  expect(screen.getByText('Ø am Tag, aus 2 Tagen mit Einträgen, kein vollständiger Tag')).toBeTruthy();
  // Too little cannot be told of days that are not whole.
  expect(screen.getByRole('radio', { name: 'Zu wenig (0)' })).toBeTruthy();
});

it('without any entry the targets stand', async () => {
  await open([]);
  expect(row('Kalorien').textContent).toContain(`Kalorien${NO_VALUE}`);
  expect(row('Kalorien').textContent).toContain('2.000');
  expect(row('Vitamin C').textContent).toContain('110');
});

it('the foods are of the days the mean is of', async () => {
  const milk = { foodId: 'bls:1', name: 'Milch' };
  await open([
    // Two complete days with 500 kcal of milk each, and one with nothing but milk.
    ...['2026-12-02', '2026-12-03'].flatMap((d, i) => [
      food(10 * i + 1, d, 0, 500, milk),
      food(10 * i + 2, d, 1, 1500, { foodId: 'bls:2', name: 'Reis' }),
    ]),
    food(31, '2026-12-04', 0, 800, milk),
  ]);
  const detail = within(screen.getByRole('complementary', { name: 'Kalorien' }));
  expect(detail.getAllByText('2.000').length).toBeGreaterThan(0);
  expect(detail.getByText('Milch').closest('button')!.textContent).toMatch(/25.*500.kcal/);
  expect(detail.getByText('Reis').closest('button')!.textContent).toMatch(/75.*1\.500.kcal/);
});
