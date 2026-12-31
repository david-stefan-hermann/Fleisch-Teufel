import type { Page } from '@playwright/test';
import { appDay } from './days';

/** Pushes a full profile, and goals per weekday from 40 days ago when asked, as another device would leave them. */
export async function seedProfile(page: Page, { weekdays = false }: { weekdays?: boolean } = {}) {
  const from = await appDay(page, -40);
  await page.evaluate(
    async ({ from, weekdays }) => {
      const base = { updatedAt: Date.now(), deleted: false };
      const records: unknown[] = [
        {
          table: 'settings',
          data: {
            ...base,
            id: 'profile',
            sex: 'male',
            birthDate: '1990-05-01',
            heightCm: 182,
            activityLevel: 'light',
            targetWeightKg: 80,
            weeklyRateKg: -0.4,
            goalKind: 'lose',
            mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
            addExerciseCalories: true,
            onboardedAt: Date.now(),
            macroPlan: null,
          },
        },
      ];
      if (weekdays)
        records.push({
          table: 'goals',
          data: {
            ...base,
            id: `g:${from}`,
            validFrom: from,
            days: Array.from({ length: 7 }, (_, i) => ({
              kcal: i > 4 ? 2300 : 1900,
              proteinG: 170,
              fatG: 60,
              carbsG: i > 4 ? 270 : 170,
            })),
            micros: {},
          },
        });
      const r = await fetch('/api/sync/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ records }),
      });
      if (!r.ok) throw new Error(`push ${r.status}`);
    },
    { from, weekdays },
  );
}
