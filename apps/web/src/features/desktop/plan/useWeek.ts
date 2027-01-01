import { addDays, startOfWeek, type ISODate } from '@ft/shared';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { useDay } from '@/components/desktop/period';
import { usePager } from '../frame/panel';
import { lastDay } from './week';

/**
 * The week in the address (`/plan?week=`): choosing one is a step of the browser history, paging several is one step
 * together. The day all pages share goes along.
 */
export function useWeek(first: ISODate, today: ISODate) {
  const { week } = useSearch({ from: '/authed/plan' });
  const navigate = useNavigate();
  const router = useRouter();
  const { setDay } = useDay();
  const monday = startOfWeek(week ?? today);
  const max = lastDay(today);
  const min = first < monday ? first : monday;
  const go = useCallback(
    (date: ISODate, paged = false) => {
      const next = startOfWeek(date);
      const now = startOfWeek(today);
      if (next === startOfWeek((router.state.location.search as { week?: ISODate }).week ?? today)) return;
      setDay(next === now ? today : next);
      void navigate({
        to: '/plan',
        search: next === now ? {} : { week: next },
        replace: paged && router.state.location.state.paged === true,
        state: { paged },
        resetScroll: false,
      });
    },
    [navigate, router, setDay, today],
  );
  const step = useCallback(
    (dir: -1 | 1) => {
      const now = startOfWeek((router.state.location.search as { week?: ISODate }).week ?? today);
      const next = addDays(now, dir * 7);
      if (dir < 0 ? addDays(next, 6) >= min : next <= max) go(next, true);
    },
    [go, max, min, router, today],
  );
  usePager(step);
  return useMemo(() => ({ monday, min, max, go, step }), [monday, min, max, go, step]);
}
