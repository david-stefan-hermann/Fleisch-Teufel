import { uuidv7 } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveRecord } from '@/db/write';
import { CustomFoodsPage } from '@/features/foods/CustomFoodsPage';

vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/features/more/ListPasteMenu', () => ({ ListPasteMenu: () => null }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));

const db = new UserDb(`cfs-${uuidv7()}`);
afterEach(() => cleanup());

it('the own foods are sorted the German way', async () => {
  const food = { barcode: null, brand: null, unit: 'g', nutrients: { ENERCC: 1 }, portions: [] };
  for (const [id, name] of [
    ['z', 'Zucker'],
    ['b', 'birne'],
    ['a', 'Äpfel'],
  ] as const)
    await saveRecord(db, 'customFoods', { ...food, id, name } as never);
  render(<CustomFoodsPage />);
  await screen.findByText('Zucker');
  const rows = screen.getByRole('list', { name: 'Eigene Lebensmittel' }).querySelectorAll('li');
  expect([...rows].map((li) => li.textContent!.match(/Zucker|birne|Äpfel/)![0])).toEqual([
    'Äpfel',
    'birne',
    'Zucker',
  ]);
});
