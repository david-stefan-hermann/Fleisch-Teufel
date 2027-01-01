import type { SettingsPlace } from '@/app/settingsPlace';
import { offered, type Area, type Offers } from './areas';

export interface Hit {
  area: Area;
  /** The card the hit leads to; null for the area as a whole. */
  card: Exclude<SettingsPlace, 'connections'> | null;
  label: string;
}

/** The areas, or what the search finds: areas of several cards by their name, single cards by name and words. */
export function findSettings(areas: readonly Area[], offers: Offers, query: string): Hit[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return areas.map((area) => ({ area, card: null, label: area.label }));
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  return areas.flatMap((area) => {
    const alone = area.cards.length === 1;
    const whole = !alone && has(area.label) ? [{ area, card: null, label: area.label }] : [];
    const cards = area.cards
      .filter(
        (c) =>
          offered(c.key, offers) && has(`${c.label} ${c.words} ${(offers.bolus && c.glucoseWords) || ''}`),
      )
      .map((c) => ({ area, card: alone ? null : c.key, label: c.label }));
    return [...whole, ...cards];
  });
}
