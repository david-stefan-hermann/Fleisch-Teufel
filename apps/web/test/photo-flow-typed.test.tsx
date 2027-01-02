import { uuidv7 } from '@ft/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { readQuickDraft } from '@/features/foods/quickDraft';
import { usePhotoFlow } from '@/features/ai/usePhotoFlow';

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));

const enqueueDescription = vi.fn(async (..._args: unknown[]) => 7);
vi.mock('@/features/ai/queue', () => ({
  enqueueDescription: (...args: unknown[]) => enqueueDescription(...args),
  enqueuePhotos: vi.fn(),
  leaveAnalysis: vi.fn(async () => {}),
  processQueue: vi.fn(async () => {}),
}));

vi.mock('@/lib/logFlow', () => ({
  prepareFlowTarget: vi.fn(),
  rememberFlowMeal: vi.fn(),
  resolveFlowMeal: vi.fn(async () => ({ dm: undefined })),
  useReturnToDiary: () => vi.fn(async () => {}),
}));

function flow() {
  return renderHook(() =>
    usePhotoFlow({ date: '2026-12-19', meal: 1, form: true, openReview: vi.fn(), closeForm: vi.fn() }),
  );
}

describe('"Analysieren" of the form sends the typed values as a clue', () => {
  beforeEach(() => {
    enqueueDescription.mockClear();
    db = new UserDb(`photo-typed-${uuidv7()}`);
  });

  it('leaves out kcal computed from the macros', async () => {
    const { result } = flow();
    await waitFor(() => expect(result.current.entry).not.toBeNull());
    // kcal follow the macros (EU formula) until typed over: 20·4 + 10·4 + 5·9 = 165.
    act(() =>
      result.current.setEntry({ text: 'Bowl', kcal: 165, kcalOwn: false, protein: 20, carbs: 10, fat: 5 }),
    );
    await act(() => result.current.describeMeal());
    expect(enqueueDescription).toHaveBeenCalledTimes(1);
    const [, input] = enqueueDescription.mock.calls[0]! as [unknown, { text: string; typed: object }];
    expect(input.text).toBe('Bowl');
    expect(input.typed).toEqual({ kcal: undefined, proteinG: 20, carbsG: 10, fatG: 5 });
    // It waits in the queue now, not as a draft.
    expect(await readQuickDraft(db)).toBeNull();
  });

  it('sends kcal the person typed', async () => {
    const { result } = flow();
    await waitFor(() => expect(result.current.entry).not.toBeNull());
    act(() =>
      result.current.setEntry({
        text: 'Döner',
        kcal: 700,
        kcalOwn: true,
        protein: 35,
        carbs: null,
        fat: null,
      }),
    );
    await act(() => result.current.describeMeal());
    const [, input] = enqueueDescription.mock.calls[0]! as [unknown, { typed: object }];
    expect(input.typed).toEqual({ kcal: 700, proteinG: 35, carbsG: undefined, fatG: undefined });
  });
});
