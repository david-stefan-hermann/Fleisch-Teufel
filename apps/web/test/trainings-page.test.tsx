import { uuidv7 } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { TrainingsPage } from '@/features/exercise/TrainingsPage';

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, 'aria-label': label }: { children?: React.ReactNode; 'aria-label'?: string }) => (
    <a href="#" aria-label={label}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));

let sessionDb: UserDb;
beforeEach(async () => {
  sessionDb = new UserDb(`tp-${uuidv7()}`);
  const item = {
    typeKey: 'strength',
    typeName: 'Krafttraining',
    minutes: 30,
    intensity: 'moderate',
    note: null,
  } as const;
  await saveTraining(sessionDb, { name: 'Gym-Besuch', items: [item], pinned: true });
  await saveTraining(sessionDb, { name: 'Zirkel', items: [item] });
});
afterEach(() => cleanup());

describe('TrainingsPage', () => {
  it('marks saved trainings like the training search: pin for pinned, no "angepinnt" badge', async () => {
    render(<TrainingsPage />);
    const gym = (await screen.findByText('Gym-Besuch')).closest('a')!;
    const zirkel = screen.getByText('Zirkel').closest('a')!;
    expect(gym.querySelector('[role="img"][aria-label="Angepinntes Training"]')).not.toBeNull();
    expect(zirkel.querySelector('[role="img"][aria-label="Training"]')).not.toBeNull();
    expect(screen.queryByText('angepinnt')).toBeNull();
  });
});
