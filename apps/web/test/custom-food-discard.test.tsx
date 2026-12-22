import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renameTo } from './rename';

// The own food editor guards unsaved changes like the meal and training editors: a router blocker
// that holds only a changed form, and `DiscardDialog` with "Weiter bearbeiten", "Verwerfen",
// "Speichern".

const food = {
  id: 'f1',
  updatedAt: 1,
  deleted: false,
  name: 'Magerquark',
  brand: null,
  barcode: null,
  unit: 'g',
  nutrients: { ENERCC: 67, PROT625: 12, CHO: 4, FAT: 0.2 },
  portions: [],
};
const params = { id: 'f1' };

vi.mock('dexie-react-hooks', () => ({
  // existing food: deps [db, id, isNew]; the copied template and the barcode twin are null.
  useLiveQuery: (_fn: unknown, deps: unknown[]) =>
    // `added` (the portions of the food page): deps [db, id].
    deps.length === 2 ? [] : deps[1] === 'f1' ? food : null,
}));
vi.mock('@/app/session', () => ({
  useDb: () => ({ transaction: (_mode: string, _tables: unknown, fn: () => unknown) => fn() }),
}));
vi.mock('@/hooks/data', () => ({ useGoals: () => [], useToday: () => '2026-12-19' }));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => 'off' }));
type Block = (a: { current: { pathname: string }; next: { pathname: string } }) => boolean;
let shouldBlock: Block = () => false;
const blocker = { status: 'idle' as 'idle' | 'blocked', reset: vi.fn(), proceed: vi.fn() };
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useParams: () => params,
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { back: vi.fn(), length: 1 } }),
  useCanGoBack: () => true,
  useBlocker: (opts: { shouldBlockFn: Block }) => {
    shouldBlock = opts.shouldBlockFn;
    return blocker;
  },
}));
vi.mock('@/components/Page', () => ({
  Page: ({ children, footer, title }: { children: ReactNode; footer?: ReactNode; title?: ReactNode }) => (
    <>
      <header>{title}</header>
      <main>
        {children}
        {footer}
      </main>
    </>
  ),
  PageMeta: () => null,
  Section: ({ children, title }: { children: ReactNode; title?: string }) => (
    <section aria-label={title}>{children}</section>
  ),
  SectionBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const upsert = vi.fn(async (_db: unknown, _t: string, _id: string, make: () => object) => make());
vi.mock('@/db/write', () => ({
  upsertRecord: (db: unknown, t: string, id: string, make: () => object) => upsert(db, t, id, make),
  deleteRecord: vi.fn(),
  restoreRecord: vi.fn(),
}));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), undo: vi.fn(), dismiss: vi.fn() }),
}));

const { CustomFoodPage } = await import('@/features/foods/CustomFoodPage');

const leave = () =>
  shouldBlock({ current: { pathname: `/custom-food/${params.id}` }, next: { pathname: '/custom-foods' } });

beforeEach(() => {
  params.id = 'f1';
  blocker.status = 'idle';
  blocker.reset.mockClear();
  blocker.proceed.mockClear();
  upsert.mockClear();
});
afterEach(cleanup);

describe('CustomFoodPage discard dialog', () => {
  it('an untouched existing food leaves without a question', () => {
    render(<CustomFoodPage />);
    expect(leave()).toBe(false);
  });

  it('an untouched new food leaves without a question, a given name asks', async () => {
    params.id = 'new';
    render(<CustomFoodPage />);
    expect(leave()).toBe(false);
    await renameTo('Omas Kuchen');
    expect(leave()).toBe(true);
  });

  it('a changed food asks on leaving, not when only its URL changes', async () => {
    render(<CustomFoodPage />);
    await renameTo('Magerquark 0,2 %');
    expect(leave()).toBe(true);
    expect(
      shouldBlock({ current: { pathname: '/custom-food/f1' }, next: { pathname: '/custom-food/f1' } }),
    ).toBe(false);
  });

  it('shows the dialog when blocked; "Verwerfen" leaves without saving', async () => {
    const view = render(<CustomFoodPage />);
    await renameTo('Magerquark neu');
    blocker.status = 'blocked';
    view.rerender(<CustomFoodPage />);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Änderungen verwerfen?');
    expect(dialog.textContent).toContain('Du hast Magerquark neu geändert');
    fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }));
    await waitFor(() => expect(blocker.proceed).toHaveBeenCalled());
    expect(upsert).not.toHaveBeenCalled();
  });

  it('"Speichern" in the dialog saves, then leaves', async () => {
    const view = render(<CustomFoodPage />);
    await renameTo('Magerquark neu');
    blocker.status = 'blocked';
    view.rerender(<CustomFoodPage />);
    const dialog = await screen.findByRole('dialog');
    const save = Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Speichern')!;
    fireEvent.click(save);
    await waitFor(() => expect(blocker.proceed).toHaveBeenCalled());
    expect(upsert).toHaveBeenCalledTimes(1);
    await expect(upsert.mock.results[0]!.value).resolves.toMatchObject({ name: 'Magerquark neu' });
  });

  it('offers no "Speichern" while the form holds a refused value', async () => {
    const view = render(<CustomFoodPage />);
    // The name cannot be emptied any more (the dialog refuses it): a refused barcode instead.
    fireEvent.change(screen.getByLabelText('Barcode (optional)'), { target: { value: '12' } });
    blocker.status = 'blocked';
    view.rerender(<CustomFoodPage />);
    const dialog = await screen.findByRole('dialog');
    const save = Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Speichern')!;
    expect(save.disabled).toBe(true);
  });
});
