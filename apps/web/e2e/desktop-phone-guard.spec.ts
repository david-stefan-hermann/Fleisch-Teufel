import { expect, test, type Page } from '@playwright/test';
import { createAccount } from './account';

/** A phone never gets the desktop variant: its pages lead to their phone pages and none of its files is loaded. */

/** Files of the frame and the desktop pages, as the build names them. */
const DESKTOP_CHUNK =
  /\/assets\/(Shell|SideNav|OverviewPage|AnalysisPage|WeightPage|PhotoComparePage|DeskPhotosPage|DesktopPage|DeskDiaryPage|DeskGoalsPage|DeskSettingsPage|TrainingPage|GlucosePage|DeskMealsPage|DeskFoodsPage|DeskShoppingPage|WeekPlanPage|WeekGrid|deskData)-/;

function loadedChunks(page: Page): string[] {
  const list: string[] = [];
  page.on('request', (r) => DESKTOP_CHUNK.test(r.url()) && list.push(r.url()));
  return list;
}

// Without the service worker, which keeps every file of the app for the offline start.
test.use({ serviceWorkers: 'block' });

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the desktop pages lead to their phone pages without any desktop file', async ({ page }) => {
    const chunks = loadedChunks(page);
    await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
    await createAccount(page);
    for (const [from, to] of [
      ['/overview', '/'],
      ['/plan', '/'],
      ['/training-plan', '/trainings'],
      ['/analysis', '/reports'],
      ['/nutrients', '/reports'],
      ['/weight', '/progress'],
      ['/photos', '/progress/photos'],
      ['/glucose', '/settings/glucose'],
    ] as const) {
      await page.goto(from);
      await expect(page, from).toHaveURL((url) => url.pathname === to);
      // The phone page is drawn: one of the tab bar, or one that has none.
      const title = {
        '/progress/photos': 'Fotos',
        '/settings/glucose': 'Blutzucker',
        '/trainings': 'Trainings',
      }[to as string];
      const drawn = title
        ? page.getByRole('heading', { level: 1, name: title })
        : page
            .getByRole('navigation', { name: 'Hauptnavigation' })
            .getByRole('button', { name: 'Eintragen' });
      await expect(drawn, from).toBeVisible();
      await expect(page.locator('html')).not.toHaveAttribute('data-desktop');
      await expect(page.locator('[data-frame]')).toHaveCount(0);
      await page.waitForLoadState('networkidle');
    }
    expect(chunks).toEqual([]);
  });
});

/** The check above would say nothing if the files had other names. */
test('a computer loads them', async ({ page }) => {
  const chunks = loadedChunks(page);
  await createAccount(page);
  await page.goto('/overview');
  await expect(page.locator('[data-frame=desk]')).toBeVisible();
  await expect.poll(() => chunks.some((u) => u.includes('/OverviewPage-'))).toBe(true);
  expect(chunks.some((u) => u.includes('/Shell-'))).toBe(true);
  await page.goto('/?date=2026-01-15');
  await expect.poll(() => chunks.some((u) => u.includes('/DeskDiaryPage-'))).toBe(true);
});
