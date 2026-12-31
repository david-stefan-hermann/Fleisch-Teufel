/** The hooks of the week plan read in one transaction, also when there is nothing to read (`hooks/plan.ts`). */
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { usePlan, usePlanShopping, usePlanWeek } from '@/hooks/plan';

const db = new UserDb('plan-hooks');
vi.mock('@/app/session', () => ({ useDb: () => db }));

describe('an account without a plan', () => {
  it('has an empty plan', async () => {
    const { result } = renderHook(() => usePlan('2026-12-28', '2027-01-03'));
    await waitFor(() => expect(result.current).toEqual([]));
  });
  it('has a week of empty days', async () => {
    const { result } = renderHook(() => usePlanWeek('2026-12-28'));
    await waitFor(() => expect(result.current?.plan).toEqual([]));
    expect(result.current!.days.map((d) => d.meals.length)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
  it('has nothing to buy', async () => {
    const { result } = renderHook(() => usePlanShopping('list', ['2026-12-31'], '2026-12-31'));
    await waitFor(() => expect(result.current).toEqual([]));
  });
});
