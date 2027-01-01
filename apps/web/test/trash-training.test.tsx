/** The section "Trainingsplan" of the trash page. The plan is invented. */
import { addDays, type PlanExercise } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import * as tp from '@/db/trainingPlan';
import { saveRecord } from '@/db/write';
import { TrashPage } from '@/features/more/TrashPage';

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
// The page frame needs a router; the cards inside it are the real ones.
vi.mock('@/components/Page', async (importActual) => ({
  ...(await importActual<typeof import('@/components/Page')>()),
  Page: ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
    <main>
      {actions}
      {children}
    </main>
  ),
}));

const TODAY = '2026-12-30';
const DATE = addDays(TODAY, -2);
const exercise = (name: string): Omit<PlanExercise, 'id'> => ({
  ...{ name, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
});
let planId: string;
let sessionId: string;
let ex: string;
let n = 0;

beforeEach(async () => {
  db = new UserDb(`trash-training-${++n}`);
  const made = await tp.createPlan(db, {
    name: 'Muster',
    units: [{ code: 'A', name: 'Rücken', exercises: [exercise('Rudern')] }],
  });
  planId = made.planId;
  const unit = (await db.trainingPlans.get(planId))!.units[0]!;
  ex = unit.exercises[0]!.id;
  const ref = { planId, unitId: unit.id, today: DATE };
  sessionId = `ts:${unit.id}:${DATE}:0`;
  await tp.tapClock(db, ref);
  await tp.tickSet(db, ref, ex, '1', true, { l: '44', r: '12' });
  await tp.finishSession(db, ref, { takeAll: false, today: DATE, at: Date.now() + 50 * 60_000 });
});
afterEach(() => {
  cleanup();
  void db.delete();
});

const section = async () => {
  const head = await screen.findByRole('heading', { name: 'Trainingsplan' });
  return within(head.closest('section')!);
};

describe('the training plan in the trash', () => {
  it('is no section while there is nothing', async () => {
    render(<TrashPage />);
    await screen.findByRole('heading', { name: 'Fotos' });
    expect(screen.queryByRole('heading', { name: 'Trainingsplan' })).toBeNull();
  });

  it('names a changed value with both versions and takes it back', async () => {
    await tp.typeSet(db, sessionId, ex, '1', { l: '42' });
    render(<TrashPage />);
    const trash = await section();
    expect(trash.getByText('A Rücken, 28.12.: Rudern, Satz 1')).toBeTruthy();
    expect(trash.getByText('44 × 12 → 42 × 12')).toBeTruthy();
    fireEvent.click(trash.getByRole('button', { name: /Rudern, Satz 1 Rückgängig/ }));
    await waitFor(async () => expect((await tp.readPast(db, planId))[0]!.rows[0]!.sets['1']!.l).toBe('44'));
  });

  it('offers what another device had typed, and takes it back', async () => {
    const at = Date.now();
    await saveRecord(db, 'trainingChanges', {
      id: `tl:${sessionId.slice(3)}:lost`,
      ...{ sessionId, kind: 'value', place: `row:${ex}/1`, label: 'Rudern, Satz 1' },
      ...{ before: { l: '46', r: '11', done: true }, after: { l: '44', r: '12', done: true } },
      ...{ at, lost: true, purgedAt: null },
    });
    render(<TrashPage />);
    const trash = await section();
    expect(trash.getByText('46 × 11 → 44 × 12')).toBeTruthy();
    expect(trash.getByText(/anderes Gerät/)).toBeTruthy();
    fireEvent.click(trash.getByRole('button', { name: /Rückgängig/ }));
    await waitFor(async () => expect((await tp.readPast(db, planId))[0]!.rows[0]!.sets['1']!.l).toBe('46'));
  });

  it('brings a deleted training back with its diary entry', async () => {
    await tp.deleteSession(db, sessionId);
    render(<TrashPage />);
    const trash = await section();
    expect(trash.getByText('A Rücken, 28.12.')).toBeTruthy();
    fireEvent.click(trash.getByRole('button', { name: /wiederherstellen/i }));
    await waitFor(async () => expect((await tp.readPast(db, planId)).length).toBe(1));
    expect((await db.exerciseEntries.toArray()).filter((e) => !e.deleted)).toHaveLength(1);
  });

  it('brings a deleted plan back; with finished trainings it cannot be deleted for good', async () => {
    await tp.deletePlan(db, planId);
    render(<TrashPage />);
    const trash = await section();
    expect(trash.getByText('Muster')).toBeTruthy();
    expect(trash.getByText('1 Training')).toBeTruthy();
    expect(trash.queryByRole('button', { name: 'Trainingsplan alle löschen' })).toBeNull();
    const empty = screen.getByRole('button', { name: 'Papierkorb leeren' });
    expect(empty.hasAttribute('disabled')).toBe(true);
    fireEvent.click(trash.getByRole('button', { name: 'Muster wiederherstellen' }));
    await waitFor(async () => expect((await db.trainingPlans.get(planId))!.deleted).toBe(false));
  });

  it('deletes for good what can go, the plan with trainings stays', async () => {
    await tp.typeSet(db, sessionId, ex, '1', { l: '42' });
    await tp.deletePlan(db, planId);
    render(<TrashPage />);
    const trash = await section();
    fireEvent.click(trash.getByRole('button', { name: 'Trainingsplan alle löschen' }));
    expect(screen.getByText(/^1 Eintrag wird/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }));
    await waitFor(async () => expect((await tp.trashedTraining(db)).map((i) => i.kind)).toEqual(['plan']));
  });
});
