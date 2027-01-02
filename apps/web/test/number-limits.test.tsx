import { dayId, uuidv7, type Goal, type Settings, type WeightEntry } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { OnboardingPage } from '@/features/goals/OnboardingPage';
import { ProfilePage } from '@/features/more/ProfilePage';
import { ProgressPage } from '@/features/progress/ProgressPage';

/*
 * A number a schema refuses is named under its field and blocks saving, on the page and in the dialog
 * that asks about unsaved changes (profile, goals, onboarding). The weight dialog words its toast like
 * every page that changes an entry.
 */

const TODAY = '2026-12-06';
let sessionDb: UserDb;
let blocked = false;
let settings: Settings;
let goals: Goal[];
let weights: WeightEntry[];
const toasts = vi.hoisted(() => {
  // jsdom has neither; uPlot (imported by the progress page) asks matchMedia when it loads.
  globalThis.matchMedia ??= (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  return { success: vi.fn(), error: vi.fn(), undo: vi.fn() };
});

vi.mock('@/lib/notify', () => ({ notify: Object.assign(vi.fn(), toasts) }));
vi.mock('@/lib/day', async (original) => ({ ...(await original<object>()), today: () => TODAY }));
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@/hooks/data', async (original) => ({
  ...(await original<object>()),
  useSettings: () => settings,
  useGoals: () => goals,
  useWeights: () => weights,
  useToday: () => TODAY,
  useCurrentWeight: () => 80,
}));
vi.mock('@/hooks/useExpenditure', () => ({ useExpenditure: () => ({ estimate: null }) }));
vi.mock('@/hooks/useWeightModel', () => ({ useWeightModel: () => null }));
vi.mock('@/hooks/useSettingsForm', () => ({
  useSettingsForm: () => ({
    blocker: { status: blocked ? 'blocked' : 'idle', reset: vi.fn(), proceed: vi.fn() },
    close: vi.fn(),
  }),
}));
vi.mock('@/components/Chart', async (original) => ({ ...(await original<object>()), Chart: () => null }));
vi.mock('@/features/progress/ExpenditureCard', () => ({ ExpenditureCard: () => null }));
vi.mock('@/features/progress/photos/ProgressPhotosSection', () => ({ ProgressPhotosSection: () => null }));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useSearch: () => ({ log: new URLSearchParams(location.search).has('log') || undefined }),
  useNavigate: () => vi.fn(() => Promise.resolve()),
  useRouter: () => ({ history: {} }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

beforeEach(() => {
  sessionDb = new UserDb(`s-${uuidv7()}`);
  blocked = false;
  settings = {
    ...DEFAULT_SETTINGS,
    updatedAt: 1,
    sex: 'male',
    birthDate: '1990-01-01',
    heightCm: 180,
    targetWeightKg: 75,
    goalKind: 'lose',
    onboardedAt: 1,
  };
  goals = [
    {
      id: dayId.goal('2026-11-01'),
      updatedAt: 1,
      deleted: false,
      validFrom: '2026-11-01',
      days: Array.from({ length: 7 }, () => ({ kcal: 2200, proteinG: 150, carbsG: 250, fatG: 70 })),
      micros: {},
    },
  ];
  weights = [
    {
      id: dayId.weight('2026-12-05'),
      updatedAt: 1,
      deleted: false,
      date: '2026-12-05',
      kg: 80,
    } as WeightEntry,
  ];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  history.replaceState(null, '', '/');
  void sessionDb.delete();
});

const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: string, text: string) => fireEvent.change(field(name), { target: { value: text } });
const fill = (name: string, text: string) => {
  type(name, text);
  fireEvent.blur(field(name));
};
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('ProfilePage', () => {
  it.each([['Größe', '40', 'Zwischen 50 und 272 cm', '110']])(
    '%s: names the range under the field and blocks saving',
    (name, wrong, message, right) => {
      render(<ProfilePage />);
      type(name, wrong);
      // While typing nothing is red yet, but nothing can be saved either.
      expect(screen.queryByText(message)).toBeNull();
      expect(button('Speichern').disabled).toBe(true);
      fireEvent.blur(field(name));
      expect(screen.getByText(message)).toBeTruthy();
      expect(field(name).getAttribute('aria-invalid')).toBe('true');
      fill(name, right);
      expect(screen.queryByText(message)).toBeNull();
      expect(button('Speichern').disabled).toBe(false);
      // May be empty.
      fill(name, '');
      expect(button('Speichern').disabled).toBe(false);
    },
  );

  it('the dialog on leaving cannot save a refused value', () => {
    const { rerender } = render(<ProfilePage />);
    fill('Größe', '300');
    blocked = true;
    rerender(<ProfilePage />);
    expect(button('Speichern').disabled).toBe(true);
    expect(button('Verwerfen').disabled).toBe(false);
  });
});

describe('GoalsPage', () => {
  it.each([
    ['Zielgewicht', '8', 'Zwischen 20 und 400 kg', '78,5'],
    ['Kalorien', '20001', 'Zwischen 0 und 20.000 kcal', '2300'],
    ['Protein', '2001', 'Zwischen 0 und 2.000 g', '160'],
    ['Kohlenh.', '4001', 'Zwischen 0 und 4.000 g', '260'],
    ['Fett', '2001', 'Zwischen 0 und 2.000 g', '80'],
    ['Salz (max.)', '1001', 'Zwischen 0 und 1.000 g', '6'],
  ])('%s: names the range under the field and blocks saving', (name, wrong, message, right) => {
    render(<GoalsPage />);
    fill(name, wrong);
    expect(screen.getByText(message)).toBeTruthy();
    expect(button('Speichern').disabled).toBe(true);
    fill(name, right);
    expect(screen.queryByText(message)).toBeNull();
    expect(button('Speichern').disabled).toBe(false);
  });

  it('Zielgewicht may be emptied, and a refused one cannot be saved from the dialog', () => {
    const { rerender } = render(<GoalsPage />);
    fill('Zielgewicht', '');
    expect(button('Speichern').disabled).toBe(false);
    fill('Zielgewicht', '8');
    blocked = true;
    rerender(<GoalsPage />);
    expect(button('Speichern').disabled).toBe(true);
  });

  it('names the weekday whose value blocks saving while another one is shown', () => {
    render(<GoalsPage />);
    fireEvent.click(screen.getByRole('switch', { name: 'Unterschiedliche Ziele je Wochentag' }));
    fill('Protein', '5000');
    expect(screen.queryByText(/^Montag: /)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /^Dienstag/ }));
    expect(field('Protein').value).toBe('150');
    expect(screen.getByText('Montag: Protein zwischen 0 und 2.000 g')).toBeTruthy();
    expect(button('Speichern').disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /^Montag/ }));
    expect(screen.queryByText(/^Montag: /)).toBeNull();
    fill('Protein', '160');
    expect(button('Speichern').disabled).toBe(false);
  });

  it.each(['Kalorien', 'Protein', 'Kohlenh.', 'Fett'])(
    '%s: stays empty while it is typed anew and blocks saving meanwhile',
    (name) => {
      render(<GoalsPage />);
      fill(name, '');
      expect(field(name).value).toBe('');
      expect(button('Speichern').disabled).toBe(true);
      expect(document.body.textContent).not.toContain('NaN');
      type(name, '1');
      type(name, '12');
      expect(field(name).value).toBe('12');
      expect(button('Speichern').disabled).toBe(false);
    },
  );

  it('an empty calorie or macro field leaves the figures that need it without a value', () => {
    render(<GoalsPage />);
    const line = () => screen.getByText(/^Makros ergeben/).textContent!.replace(/\s/g, ' ');
    fill('Protein', '');
    expect(line()).toBe('Makros ergeben – kcal · – % Protein, 45 % KH, 29 % Fett');
    fill('Protein', '150');
    fill('Kalorien', '');
    expect(line()).toBe('Makros ergeben 2.230 kcal · – % Protein, – % KH, – % Fett');
    expect(screen.queryByRole('button', { name: 'Kalorien anpassen' })).toBeNull();
    expect(button('Makros übernehmen').disabled).toBe(true);
    // The template and the nutrient targets go on from the stored calories.
    expect(field('Ballaststoffe (mind.)').placeholder).toBe('30');
  });

  it('names the weekday with an empty field while another one is shown', () => {
    render(<GoalsPage />);
    fireEvent.click(screen.getByRole('switch', { name: 'Unterschiedliche Ziele je Wochentag' }));
    fill('Kalorien', '');
    expect(screen.queryByText(/^Montag: /)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /^Dienstag/ }));
    expect(screen.getByText('Montag: Kalorien fehlt')).toBeTruthy();
    expect(button('Speichern').disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /^Montag/ }));
    expect(field('Kalorien').value).toBe('');
  });

  it('the dialog on leaving cannot save an empty value', () => {
    const { rerender } = render(<GoalsPage />);
    fill('Fett', '');
    blocked = true;
    rerender(<GoalsPage />);
    expect(button('Speichern').disabled).toBe(true);
  });

  it('the dialog on leaving cannot save a refused value', () => {
    const { rerender } = render(<GoalsPage />);
    fill('Kalorien', '99999');
    blocked = true;
    rerender(<GoalsPage />);
    expect(button('Speichern').disabled).toBe(true);
  });
});

describe('OnboardingPage', () => {
  const next = () => fireEvent.click(button('Weiter'));

  it('takes the same heights as the profile', () => {
    settings.heightCm = 110;
    render(<OnboardingPage />);
    expect(button('Weiter').disabled).toBe(false);
    fill('Größe', '273');
    expect(screen.getByText('Zwischen 50 und 272 cm')).toBeTruthy();
    expect(button('Weiter').disabled).toBe(true);
  });

  it('stops at a target weight the settings refuse, an empty one is fine', () => {
    render(<OnboardingPage />);
    next();
    next();
    fill('Zielgewicht (optional)', '8');
    expect(screen.getByText('Zwischen 20 und 400 kg')).toBeTruthy();
    expect(button('Weiter').disabled).toBe(true);
    fill('Zielgewicht (optional)', '');
    expect(button('Weiter').disabled).toBe(false);
  });

  it.each([
    ['19,9', false],
    ['20', true],
    ['400', true],
    ['401', false],
  ])('takes the body weight the weight record takes (%s)', (kg, ok) => {
    render(<OnboardingPage />);
    fill('Aktuelles Gewicht', kg);
    expect(screen.queryByText('Zwischen 20 und 400 kg') === null).toBe(ok);
    expect(button('Weiter').disabled).toBe(!ok);
  });

  it('cannot save with an empty or refused daily target', () => {
    render(<OnboardingPage />);
    next();
    next();
    next();
    expect(button('Ziele speichern').disabled).toBe(false);
    for (const name of ['Kalorien', 'Protein', 'Kohlenh.', 'Fett']) {
      const before = field(name).value;
      fill(name, '');
      expect(button('Ziele speichern').disabled, `${name} empty`).toBe(true);
      fill(name, '30000');
      expect(screen.getByText(/^Zwischen 0 und /)).toBeTruthy();
      expect(button('Ziele speichern').disabled, `${name} too high`).toBe(true);
      fill(name, before);
      expect(button('Ziele speichern').disabled).toBe(false);
    }
  });
});

describe('older weight entries', () => {
  it('load more through the foot row of the list', () => {
    weights = Array.from({ length: 70 }, (_, k) => {
      const date = new Date(Date.UTC(2026, 8, 1 + k)).toISOString().slice(0, 10);
      return { id: dayId.weight(date), updatedAt: 1, deleted: false, date, kg: 80 } as WeightEntry;
    });
    render(<ProgressPage />);
    fireEvent.click(button('Ältere Einträge (63)'));
    const more = button('Ältere Einträge laden (3)');
    expect(more.hasAttribute('data-row-foot')).toBe(true);
    fireEvent.click(more);
    expect(screen.queryByRole('button', { name: /^Ältere Einträge laden/ })).toBeNull();
  });
});

describe('weight dialog', () => {
  it('a changed entry says what it was and is, with the way back', async () => {
    await sessionDb.weightEntries.bulkPut(weights);
    render(<ProgressPage />);
    fireEvent.click(screen.getByRole('button', { name: /12\.2026/ }));
    fill('Genauer Wert', '81');
    fireEvent.click(button('Änderungen übernehmen'));
    await waitFor(() =>
      expect(toasts.undo).toHaveBeenCalledWith(
        'Gewicht von 80 auf 81\u00a0kg geändert',
        expect.any(Function),
      ),
    );
    expect(await sessionDb.weightEntries.get(dayId.weight('2026-12-05'))).toMatchObject({ kg: 81 });
  });

  it('a new entry says what was logged', async () => {
    history.replaceState(null, '', '/?log');
    render(<ProgressPage />);
    fill('Genauer Wert', '81,5');
    fireEvent.click(button('Eintragen'));
    await waitFor(() =>
      expect(toasts.undo).toHaveBeenCalledWith('81,5 kg eingetragen', expect.any(Function)),
    );
  });
});
