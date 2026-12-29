import { dayId, groupTrainingEntries, trainingKcal, uuidv7, type Intensity } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ShouldBlockFn } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { liveTrainings, logTrainings, saveTraining } from '@/db/entries';
import { groupVersion } from '@/db/groupDraft';
import {
  addActivityToTrainingGroup,
  draftFromTrainingEntries,
  readTrainingGroupDraft,
  saveTrainingGroupDraft,
  trainingGroupEntries,
  writeTrainingGroupDraft,
} from '@/db/trainingGroupDraft';
import { deleteRecord, saveRecord } from '@/db/write';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { SportPage } from '@/features/exercise/SportPage';
import { TrainingSearchPage } from '@/features/exercise/TrainingSearchPage';
import {
  formatInto,
  intoParam,
  parseFoodInto,
  parseInto,
  trainingIntoParam,
  trainingTarget,
} from '@/lib/into';

/*
 * "Aktivität hinzufügen" on the page of a logged training package (plan "trainingspaket-seite",
 * block 6): the way of the training editor (`into`, training search, sport page "Hinzufügen",
 * `returnFromInto`) with the target `tgroup:<id>`.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
const DAY = '2026-11-05';
let params: { groupId?: string; typeKey?: string; entryId?: string } = {};
let search: Record<string, unknown> = {};
const navigate = vi.fn();
const blocker = {
  status: 'idle' as 'idle' | 'blocked',
  reset: vi.fn(),
  proceed: vi.fn(),
  shouldBlockFn: null as ShouldBlockFn | null,
};
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
  Navigate: () => null,
  useParams: () => params,
  useSearch: () => search,
  useNavigate: () => navigate,
  useRouter: () => ({ history: { location: { state: {} }, go: vi.fn() } }),
  useBlocker: (opts: { shouldBlockFn: ShouldBlockFn }) => {
    blocker.shouldBlockFn = opts.shouldBlockFn;
    return blocker;
  },
}));
vi.mock('@/lib/logFlow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/logFlow')>()),
  useReturnToDiary: () => async () => {},
}));
const said: { kind: 'success' | 'error' | 'undo'; message: string }[] = [];
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: (message: string) => said.push({ kind: 'success', message }),
    error: (message: string) => said.push({ kind: 'error', message }),
    undo: (message: string) => {
      said.push({ kind: 'undo', message });
      return 'undo';
    },
    dismiss: () => 0,
  });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

let db: UserDb;
beforeEach(() => {
  db = new UserDb(`dta-${uuidv7()}`);
  params = {};
  search = {};
  navigate.mockClear();
  blocker.status = 'idle';
  blocker.shouldBlockFn = null;
  said.length = 0;
});
afterEach(() => cleanup());

const STRENGTH = { light: 3.5, moderate: 5.0, vigorous: 6.0 };
const RUN = { light: 7, moderate: 9.8, vigorous: 11.8 };
const CYCLING_MODERATE = 6.8;

const weigh = (date: string, kg: number) =>
  saveRecord(db, 'weightEntries', { id: dayId.weight(date), date, kg });

const row = (
  typeKey: string,
  name: string,
  met: number,
  kg: number,
  minutes: number,
  intensity: Intensity,
) => ({
  typeKey,
  name,
  minutes,
  intensity,
  met,
  weightKg: kg,
  kcal: trainingKcal(met, kg, minutes),
  note: null,
});

/** "Push Day": strength 45 min and running 20 min, logged with 70 kg; returns its group id. */
async function seedPackage() {
  const templateId = await saveTraining(db, {
    name: 'Push Day',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
      { typeKey: 'running', typeName: 'Laufen / Joggen', minutes: 20, intensity: 'light', note: null },
    ],
  });
  const ids = await logTrainings(db, DAY, [
    { ...row('strength', 'Krafttraining', STRENGTH.moderate, 70, 45, 'moderate'), templateId, group: 'p' },
    { ...row('running', 'Laufen / Joggen', RUN.light, 70, 20, 'light'), templateId, group: 'p' },
  ]);
  const groupId = (await db.exerciseEntries.get(ids[0]!))!.groupId!;
  return { templateId, ids, groupId };
}

const cycling = {
  typeKey: 'cycling',
  name: 'Radfahren',
  minutes: 30,
  intensity: 'moderate' as const,
  met: CYCLING_MODERATE,
  note: '',
};

const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));
const footer = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const openRow = () => document.querySelector('[aria-expanded="true"]')?.textContent ?? '';

describe('into target tgroup', () => {
  it('parses and formats a logged package; only the training search takes it', () => {
    const into = { kind: 'trainingGroup' as const, groupId: '0199c3a0-7f1e-7abc-8def-0123456789ab' };
    expect(formatInto(into)).toBe('tgroup:0199c3a0-7f1e-7abc-8def-0123456789ab');
    expect(parseInto(formatInto(into))).toEqual(into);
    expect(parseInto('tgroup:')).toBeNull();
    expect(parseInto('tgroup:<x>')).toBeNull();
    expect(trainingIntoParam('tgroup:abc')).toBe('tgroup:abc');
    expect(trainingTarget('tgroup:abc')).toEqual({ kind: 'trainingGroup', groupId: 'abc' });
    expect(trainingTarget('training:t1')).toEqual({ kind: 'training', templateId: 't1' });
    // No food target: the food search drops it.
    expect(parseFoodInto('tgroup:abc')).toBeNull();
    expect(intoParam('tgroup:abc')).toBeUndefined();
    expect(trainingTarget('group:abc')).toBeNull();
  });
});

describe('addActivityToTrainingGroup', () => {
  it('starts a draft from the entries and appends the activity without an entry', async () => {
    const { groupId } = await seedPackage();
    expect(await addActivityToTrainingGroup(db, groupId, DAY, cycling)).toBe(true);
    const entries = await trainingGroupEntries(db, groupId, DAY);
    const draft = (await readTrainingGroupDraft(db, groupId))!;
    expect(draft.baseUpdatedAt).toBe(groupVersion(entries));
    expect(draft.items.map((i) => i.entryId)).toEqual([entries[0]!.id, entries[1]!.id, null]);
    expect(draft.items[2]).toEqual({ ...cycling, entryId: null, stored: null, own: null });
  });

  it('appends to an existing draft and keeps its changes', async () => {
    const { groupId } = await seedPackage();
    const draft = draftFromTrainingEntries(await trainingGroupEntries(db, groupId, DAY));
    await writeTrainingGroupDraft(db, { ...draft, items: [{ ...draft.items[0]!, minutes: 60 }] });
    await addActivityToTrainingGroup(db, groupId, DAY, cycling);
    const now = (await readTrainingGroupDraft(db, groupId))!;
    expect(now.items.map((i) => [i.typeKey, i.minutes])).toEqual([
      ['strength', 60],
      ['cycling', 30],
    ]);
  });

  it('answers false for a package that is gone', async () => {
    const { groupId, ids } = await seedPackage();
    for (const id of ids) await deleteRecord(db, 'exerciseEntries', id);
    expect(await addActivityToTrainingGroup(db, groupId, DAY, cycling)).toBe(false);
    expect(await addActivityToTrainingGroup(db, 'nope', DAY, cycling)).toBe(false);
    expect(await readTrainingGroupDraft(db, groupId)).toBeNull();
  });

  it('saves the added activity as an entry of the package with the weight of its day, the day renumbered', async () => {
    await weigh('2026-11-01', 82);
    await weigh(DAY, 80);
    await weigh('2026-11-09', 77);
    const { groupId, templateId } = await seedPackage();
    // A single training logged after the package stays after it.
    await logTrainings(db, DAY, [row('walking', 'Spazierengehen', 3.5, 80, 30, 'moderate')]);
    await addActivityToTrainingGroup(db, groupId, DAY, cycling);
    expect(await saveTrainingGroupDraft(db, (await readTrainingGroupDraft(db, groupId))!)).toBeTruthy();
    const entries = await trainingGroupEntries(db, groupId, DAY);
    expect(entries.map((e) => e.typeKey)).toEqual(['strength', 'running', 'cycling']);
    expect(entries[2]).toMatchObject({
      groupId,
      templateId,
      date: DAY,
      met: CYCLING_MODERATE,
      weightKg: 80,
      kcal: trainingKcal(CYCLING_MODERATE, 80, 30),
      note: null,
    });
    const rows = groupTrainingEntries(await liveTrainings(db, DAY));
    expect(rows.map((r) => (r.kind === 'group' ? r.groupId : r.entry.typeKey))).toEqual([groupId, 'walking']);
    const all = (await liveTrainings(db, DAY)).sort((a, b) => a.loggedAt - b.loggedAt);
    expect(new Set(all.map((e) => e.loggedAt)).size).toBe(all.length);
    expect(await readTrainingGroupDraft(db, groupId)).toBeNull();
  });
});

describe('"Aktivität hinzufügen" on the package page', () => {
  it('opens the training search with the package as target; the blocker lets that way through', async () => {
    await weigh(DAY, 80);
    const { groupId } = await seedPackage();
    params = { groupId };
    search = { date: DAY };
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    // A change first, so the blocker would stop any other way.
    fireEvent.change(screen.getByLabelText('Dauer'), { target: { value: '60' } });
    await settle();
    const into = `tgroup:${groupId}`;
    const blocks = (pathname: string, next: Record<string, unknown>) =>
      blocker.shouldBlockFn!({ next: { pathname, search: next } } as unknown as Parameters<ShouldBlockFn>[0]);
    expect(blocks('/exercise', { date: DAY, into })).toBe(false);
    expect(blocks('/sport/cycling', { date: DAY, into })).toBe(false);
    expect(blocks('/exercise', { date: DAY })).toBe(true);
    expect(blocks('/exercise', { date: DAY, into: 'tgroup:other' })).toBe(true);
    expect(blocks('/', { date: DAY })).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Aktivität hinzufügen' }));
    expect(navigate).toHaveBeenCalledWith({ to: '/exercise', search: { date: DAY, into } });
  });

  it('titles the search "Aktivität hinzufügen" and lists only sports', async () => {
    const { groupId } = await seedPackage();
    await saveTraining(db, {
      name: 'Beine',
      items: [
        { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
      ],
    });
    search = { date: DAY, into: `tgroup:${groupId}` };
    render(<TrainingSearchPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Aktivität hinzufügen' })).toBeTruthy();
    // The sports are listed once the search read the device (slow when the whole suite runs at once);
    // then the saved training would have shown too.
    expect((await screen.findAllByText('Radfahren', {}, { timeout: 5000 })).length).toBeGreaterThan(0);
    await settle();
    expect(screen.queryByText('Beine')).toBeNull();
  });

  it('adds from the sport page, returns to the package with the new activity open; saving writes it', async () => {
    await weigh(DAY, 80);
    const { groupId, templateId } = await seedPackage();
    // The sport page with the package as target says "Hinzufügen".
    params = { typeKey: 'cycling' };
    search = { date: DAY, into: `tgroup:${groupId}` };
    const sport = render(<SportPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hinzufügen' }));
    // Without a remembered start the way back opens the package page directly.
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: '/diary-training/$groupId',
        params: { groupId },
        search: { date: DAY },
        replace: true,
      }),
    );
    sport.unmount();

    navigate.mockClear();
    params = { groupId };
    search = { date: DAY };
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    expect(openRow()).toContain('Radfahren');
    expect(footer('Änderungen übernehmen').disabled).toBe(false);
    expect(blocker.shouldBlockFn!({ next: { pathname: '/', search: {} } } as never)).toBe(true);
    fireEvent.click(footer('Änderungen übernehmen'));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const entries = await trainingGroupEntries(db, groupId, DAY);
    expect(entries.map((e) => e.typeKey)).toEqual(['strength', 'running', 'cycling']);
    expect(entries[2]).toMatchObject({
      templateId,
      weightKg: 80,
      kcal: trainingKcal(CYCLING_MODERATE, 80, 30),
    });
    expect(said).toContainEqual({ kind: 'undo', message: '„Push Day“ geändert' });
  });

  it('discarding drops the added activity', async () => {
    await weigh(DAY, 80);
    const { groupId } = await seedPackage();
    await addActivityToTrainingGroup(db, groupId, DAY, cycling);
    params = { groupId };
    search = { date: DAY };
    const view = render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    blocker.status = 'blocked';
    view.rerender(<DiaryTrainingPage />);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Verwerfen' }));
    await waitFor(() => expect(blocker.proceed).toHaveBeenCalled());
    expect(await readTrainingGroupDraft(db, groupId)).toBeNull();
    expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.typeKey)).toEqual([
      'strength',
      'running',
    ]);
  });

  it('says the package is gone when it was deleted while the sport page was open', async () => {
    const { groupId, ids } = await seedPackage();
    params = { typeKey: 'cycling' };
    search = { date: DAY, into: `tgroup:${groupId}` };
    render(<SportPage />);
    const add = await screen.findByRole('button', { name: 'Hinzufügen' });
    for (const id of ids) await deleteRecord(db, 'exerciseEntries', id);
    fireEvent.click(add);
    await waitFor(() =>
      expect(said).toContainEqual({ kind: 'error', message: 'Den Eintrag gibt es nicht mehr' }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });
});
