import { startOfWeek, type ISODate } from '@ft/shared';
import type { LinkProps } from '@tanstack/react-router';
import { today } from '@/lib/day';
import {
  IconChart,
  IconDashboard,
  IconDiary,
  IconGallery,
  IconGoal,
  IconMeals,
  IconNutrients,
  IconOwnFood,
  IconPlan,
  IconSettings,
  IconShopping,
  IconTraining,
  IconWeight,
  type IconType,
} from '@/components/icons';

export interface PageEntry {
  path: NonNullable<LinkProps['to']>;
  title: string;
  icon: IconType;
  group: 'Tag' | 'Auswertung' | 'Sammlungen' | 'Einstellungen';
  /** The key after "G" (go to). */
  key: string;
  /** More words the command palette finds it by. */
  words: string;
  /** Pages elsewhere in the router that belong to it. */
  also?: readonly string[];
}
export const GROUPS = ['Tag', 'Auswertung', 'Sammlungen'] as const;

/** The navigation of the desktop variant, in its order. */
export const pages: readonly PageEntry[] = [
  {
    path: '/overview',
    title: 'Übersicht',
    icon: IconDashboard,
    group: 'Tag',
    key: 'u',
    words: 'Dashboard Start',
  },
  {
    path: '/',
    title: 'Tagebuch',
    icon: IconDiary,
    group: 'Tag',
    key: 't',
    words: 'Heute Tag Mahlzeiten Notiz Kalender Monat Jahr',
    also: [
      '/calendar',
      '/diary-meal',
      '/diary-group',
      '/diary-training',
      '/day',
      '/entry',
      '/quick-add',
      '/exercise-entry',
    ],
  },
  {
    path: '/plan',
    title: 'Wochenplan',
    icon: IconPlan,
    group: 'Tag',
    key: 'w',
    words: 'Planen Woche Essensplan Vorkochen',
  },
  {
    path: '/analysis',
    title: 'Analyse',
    icon: IconChart,
    group: 'Auswertung',
    key: 'a',
    words: 'Diagramme Zusammenhang Vergleich',
  },
  {
    path: '/nutrients',
    title: 'Nährstoffe',
    icon: IconNutrients,
    group: 'Auswertung',
    key: 'n',
    words: 'Makros Vitamine Mineralstoffe Quellen Berichte Export CSV',
    also: ['/reports'],
  },
  {
    path: '/weight',
    title: 'Gewicht',
    icon: IconWeight,
    group: 'Auswertung',
    key: 'g',
    words: 'Trend Prognose Verlauf Kreatin',
    also: ['/progress'],
  },
  {
    path: '/trainings',
    title: 'Training',
    icon: IconTraining,
    group: 'Auswertung',
    key: 'r',
    words: 'Schritte Sport Aktivitäten Trainings Eigene Sportarten',
    also: ['/custom-sports', '/steps'],
  },
  {
    path: '/progress/photos',
    title: 'Fotos',
    icon: IconGallery,
    group: 'Auswertung',
    key: 'f',
    words: 'Vergleich Zeitraffer Posen',
    also: ['/progress/verlauf'],
  },
  {
    path: '/goals',
    title: 'Bedarf und Ziele',
    icon: IconGoal,
    group: 'Auswertung',
    key: 'z',
    words: 'Verbrauch Kalorienziel Makros',
    also: ['/onboarding'],
  },
  {
    path: '/meals',
    title: 'Meals',
    icon: IconMeals,
    group: 'Sammlungen',
    key: 'm',
    words: 'Rezepte Zutaten',
  },
  {
    path: '/custom-foods',
    title: 'Lebensmittel',
    icon: IconOwnFood,
    group: 'Sammlungen',
    key: 'l',
    words: 'Eigene Datenbank Portionen Barcode',
    also: ['/custom-food'],
  },
  {
    path: '/shopping',
    title: 'Einkaufslisten',
    icon: IconShopping,
    group: 'Sammlungen',
    key: 'e',
    words: 'Liste',
  },
  {
    path: '/more',
    title: 'Einstellungen',
    icon: IconSettings,
    group: 'Einstellungen',
    key: 's',
    words: 'Profil Konto Aussehen Papierkorb Daten Assistent',
    also: ['/settings', '/about'],
  },
];

/** The entry a page belongs to: the one with the longest address it lies under; null for a page of none (the search). */
export function entryOf(path: string): PageEntry | null {
  let best: PageEntry | null = null;
  let length = 0;
  for (const page of pages)
    for (const own of [page.path, ...(page.also ?? [])])
      if (own.length > length && (path === own || (own !== '/' && path.startsWith(`${own}/`)))) {
        best = page;
        length = own.length;
      }
  return best;
}

/** Where an entry leads: the diary shows the day that is selected (`useDay`), the week plan its week. */
export function addressOf(
  to: PageEntry['path'],
  day: ISODate,
): { to: PageEntry['path']; search?: { date: ISODate } | { week: ISODate } } {
  if (to === '/' && day !== today()) return { to, search: { date: day } };
  const week = startOfWeek(day);
  return to === '/plan' && week !== startOfWeek(today()) ? { to, search: { week } } : { to };
}
