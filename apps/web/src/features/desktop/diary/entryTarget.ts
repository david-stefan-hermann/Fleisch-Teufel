import type { FoodEntry } from '@ft/shared';
import type { PhoneTarget } from '../frame/shellContext';

/** The phone page of a diary entry, or (`whole`) of the group it is in, as the rows of `MealCard` link it. */
export function entryTarget(e: FoodEntry, whole: boolean): PhoneTarget {
  if (whole && e.groupId)
    return { to: '/diary-group/$groupId', params: { groupId: e.groupId }, search: { date: e.date } };
  if (e.source === 'quick')
    return { to: '/quick-add', search: { date: e.date, meal: e.meal, entryId: e.id } };
  return { to: '/entry/$entryId', params: { entryId: e.id } };
}

/** The entry or group a phone page shows right now (`shown` of the table), from its address. */
export function shownEntry(href: string): string | null {
  const [path = '', query = ''] = href.split('?');
  const id =
    /^\/(?:entry|diary-group)\/([^/]+)/.exec(path)?.[1] ??
    (path === '/quick-add' ? new URLSearchParams(query).get('entryId') : null);
  return id ? decodeURIComponent(id).replaceAll('"', '') : null;
}
