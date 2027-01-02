import { uuidv7, type AiAnalysisResult, type Food } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IconReanalyze, IconSaved, IconSaveForReuse } from '@/components/icons';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { aiMealItems, logTrainings, saveTraining } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { ResultEditor } from '@/features/ai/ReviewStep';
import { SportPage } from '@/features/exercise/SportPage';
import { anatomy, closeMenu, lucideOf, openMenu, pickItem, settledMenu } from './headMenu';

/**
 * Twins of "save for reuse" (plan `2026-12-koepfe-ein-menue.md`, H2, in the head's ⋯ since H1): the group
 * page, the package page (both in `group-pages-pins.test.tsx`), the sport page of a logged training and
 * the AI review offer, by one table, "Als … speichern" (attached to nothing live), „„…“ aktualisieren“ with
 * `IconSaved` (attached and different) or nothing (attached and equal). The item has the same anatomy
 * everywhere: kind order, icon, never red, never a word beside it.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useSessionContext: () => ({ serverInfo: null }) }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
  navigations: [] as Record<string, unknown>[],
}));
vi.mock('@tanstack/react-router', () => ({
  // A link says where it goes: the target in `href`, its search params as JSON.
  Link: ({
    children,
    to,
    params,
    search,
    'aria-label': label,
  }: {
    children?: ReactNode;
    to?: string;
    params?: Record<string, string>;
    search?: unknown;
    'aria-label'?: string;
  }) => (
    <a
      href={Object.entries(params ?? {}).reduce((s, [k, v]) => s.replace(`$${k}`, v), to ?? '#')}
      aria-label={label}
      data-search={JSON.stringify(search ?? null)}
    >
      {children}
    </a>
  ),
  Navigate: () => null,
  // Applies a search update to the mocked URL, as the router does.
  useNavigate:
    () =>
    async ({ search }: { search?: unknown }) => {
      if (typeof search === 'function') route.search = search(route.search) as Record<string, unknown>;
      else if (search) route.search = search as Record<string, unknown>;
      route.navigations.push(route.search);
    },
  useParams: () => route.params,
  useSearch: () => route.search,
  useBlocker: () => ({ status: 'idle' }),
  useRouter: () => ({
    history: { length: 1, back: vi.fn(), go: vi.fn() },
    navigate: vi.fn(),
    state: { location: { pathname: '/x', state: {} } },
  }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', state: {} } }),
}));
vi.mock('@/lib/logFlow', async (orig) => ({
  ...(await orig<typeof import('@/lib/logFlow')>()),
  useReturnToDiary: () => async () => {},
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
vi.mock('@/features/ai/CameraStep', () => ({ CameraCapture: () => null }));
vi.mock('@/features/ai/useAiImage', () => ({ useAiImages: () => [] }));
vi.mock('@/features/ai/queue', async (orig) => ({
  ...(await orig<typeof import('@/features/ai/queue')>()),
  processQueue: async () => {},
}));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  endpoints: {
    aiStatus: () => Promise.resolve({ enabled: false }),
    aiChoices: () => Promise.resolve(),
  },
}));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, { success: () => 0, error: () => 0, undo: () => 0, dismiss: () => {} });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

const DAY = '2026-12-18';
const LIVE = { timeout: 5_000 };
let sessionDb: UserDb;

const nudeln: Food = {
  id: 'bls:N',
  source: 'bls',
  sourceId: 'bls:N',
  name: 'Nudeln gekocht',
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { ENERCC: 150 },
  portions: [],
};
const result: AiAnalysisResult = {
  analysisId: 'a1',
  dishName: 'Nudeln',
  items: [
    {
      name: 'Nudeln',
      grams: 200,
      confidence: 'high',
      preparation: null,
      packaged: false,
      searchTerms: [],
      candidates: [{ food: nudeln, score: 1 }],
    },
  ],
  notes: null,
  model: 'claude-opus-5-5',
  usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
};

beforeEach(() => {
  sessionDb = new UserDb(`save-offer-twin-${uuidv7()}`);
  route.params = {};
  route.search = {};
  route.navigations = [];
});
afterEach(() => cleanup());

/** The save item of the head's ⋯ (words and icon), null when the menu offers none. */
async function saveItem() {
  const header = await screen.findByRole('banner');
  await waitFor(() => expect(header.querySelector('[aria-label^="Aktionen für "]')).not.toBeNull(), LIVE);
  const rows = await settledMenu(header, /^Aktionen für /);
  const save = rows.find((r) => /^Als |aktualisieren$/.test(r.text ?? ''));
  return save ? { text: save.text, icon: save.icon, red: save.red } : null;
}

/** An analysis in the queue, its review saved as `savedMealId` (or not). */
async function review(savedMealId: string | null, mealName = 'Nudeln') {
  const localId = (await sessionDb.aiQueue.add({
    createdAt: 1,
    date: DAY,
    meal: 0,
    diaryMealId: null,
    text: '',
    status: 'done',
    result,
    draft: {
      meal: 0,
      mealName,
      savedMealId,
      rows: [
        {
          key: 'ai-0',
          name: 'Nudeln',
          grams: 200,
          confidence: 'high',
          candidates: [nudeln],
          foodId: 'bls:N',
        },
      ],
    },
  } as AiQueueItem)) as number;
  return render(
    <ResultEditor item={(await sessionDb.aiQueue.get(localId))!} busy={false} onClose={() => {}} />,
  );
}
/** The saved meal of the review: the same ingredient, or with a second one (then it differs). */
async function savedMeal(extra: boolean) {
  const id = uuidv7();
  const sauce = { ...nudeln, id: 'bls:S', sourceId: 'bls:S', name: 'Tomatensoße' };
  await saveRecord(sessionDb, 'meals', {
    id,
    name: 'Nudeln',
    photoId: null,
    cookedGrams: null,
    items: aiMealItems([
      { food: nudeln, grams: 200, portion: null },
      ...(extra ? [{ food: sauce, grams: 80, portion: null }] : []),
    ]),
  });
  return id;
}

describe('the save item of the AI review and the sport page follows the one table', () => {
  it('the review: "Als Meal speichern", „…“ aktualisieren while it differs, nothing while equal', async () => {
    let view = await review(null);
    const free = await saveItem();
    const first = anatomy(await openMenu(screen.getByRole('banner'), /^Aktionen für /))[0]!;
    const firstRow = { text: first.text, icon: first.icon };
    await closeMenu();
    view.unmount();
    view = await review(await savedMeal(true));
    const differs = await saveItem();
    view.unmount();
    await review(await savedMeal(false));
    const equal = await saveItem();
    expect(free).toEqual({ text: 'Als Meal speichern', icon: lucideOf(<IconSaveForReuse />), red: false });
    // Its ⋯ starts with "Neu analysieren", as the group page of a group with photos.
    expect(firstRow).toEqual({ text: 'Neu analysieren', icon: lucideOf(<IconReanalyze />) });
    expect(differs).toEqual({ text: '„Nudeln“ aktualisieren', icon: lucideOf(<IconSaved />), red: false });
    expect(equal).toBeNull();
  });

  it('the sport page of an entry: from its live saved training and equal nothing, a lone training "Als …"', async () => {
    const templateId = await saveTraining(sessionDb, {
      name: 'Runde',
      items: [{ typeKey: 'running', typeName: 'Laufen', minutes: 30, intensity: 'moderate', note: null }],
    });
    const run = {
      typeKey: 'running',
      name: 'Laufen',
      minutes: 30,
      intensity: 'moderate' as const,
      met: 6,
      weightKg: 80,
      kcal: 300,
      note: null,
    };
    const [fromSaved] = await logTrainings(sessionDb, DAY, [{ ...run, templateId }]);
    const [lone] = await logTrainings(sessionDb, DAY, [run]);
    route.params = { entryId: fromSaved! };
    const view = render(<SportPage />);
    const equal = await saveItem();
    view.unmount();
    route.params = { entryId: lone! };
    render(<SportPage />);
    const free = await saveItem();
    expect(equal).toBeNull();
    expect(free).toEqual({
      text: 'Als Training speichern',
      icon: lucideOf(<IconSaveForReuse />),
      red: false,
    });
  });

  it('the review renamed by its title: the update names the saved meal, keeps its name, takes the parts', async () => {
    const id = await savedMeal(true);
    await review(id, 'Pasta Bowl');
    expect((await saveItem())?.text).toBe('„Nudeln“ aktualisieren');
    await pickItem(/^Aktionen für /, '„Nudeln“ aktualisieren');
    // The sauce goes: the total amount changes by much, so it asks first.
    fireEvent.click(await screen.findByRole('button', { name: 'Aktualisieren' }));
    await waitFor(async () => expect((await sessionDb.meals.get(id))!.items).toHaveLength(1));
    expect((await sessionDb.meals.get(id))!.name).toBe('Nudeln');
  });

  it('the sport page of a lone entry: "Als Training speichern" attaches the entry to the new training', async () => {
    const [lone] = await logTrainings(sessionDb, DAY, [
      {
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'moderate' as const,
        met: 6,
        weightKg: 80,
        kcal: 300,
        note: null,
      },
    ]);
    route.params = { entryId: lone! };
    render(<SportPage />);
    await saveItem();
    await pickItem(/^Aktionen für /, 'Als Training speichern');
    fireEvent.click(await screen.findByRole('button', { name: 'Training speichern' }));
    await waitFor(async () => expect((await sessionDb.exerciseEntries.get(lone!))!.templateId).toBeTruthy());
    const template = await sessionDb.exerciseTemplates.get(
      (await sessionDb.exerciseEntries.get(lone!))!.templateId!,
    );
    expect(template?.deleted).toBeFalsy();
  });
});
