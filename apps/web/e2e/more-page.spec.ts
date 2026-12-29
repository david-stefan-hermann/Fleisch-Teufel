import { expect, test, type Page } from '@playwright/test';

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`more-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

/** A settings record as an app version before the progress photos stored it: no field `poses` at all. */
async function storeOldSettings(page: Page) {
  // The device database is opened a moment after the registration answered.
  await expect
    .poll(() =>
      page.evaluate(async () => (await indexedDB.databases()).some((d) => d.name?.startsWith('ft-user-'))),
    )
    .toBe(true);
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases();
    const name = dbs.find((d) => d.name?.startsWith('ft-user-'))!.name!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('settings', 'readwrite');
      tx.objectStore('settings').put({
        id: 'profile',
        updatedAt: Date.now(),
        deleted: false,
        sex: 'male',
        birthDate: '1990-01-01',
        heightCm: 180,
        activityLevel: 'light',
        targetWeightKg: null,
        weeklyRateKg: -0.5,
        goalKind: null,
        mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
        addExerciseCalories: true,
        onboardedAt: Date.now(),
        macroPlan: null,
        weightStepKg: null,
        weightRangeKg: null,
        stepsMinimum: null,
        addStepsCalories: null,
        customMealNames: null,
        legacyMealNames: null,
        dayStartHour: null,
        waterPhases: null,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
}

test('Mehr loads with a settings record from an older app version (no poses)', async ({ page }) => {
  await register(page);
  await storeOldSettings(page);
  await page.goto('/more');
  await expect(page.getByRole('heading', { name: 'Mehr' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Posen/ })).toBeVisible();
  await expect(page.getByText('Die Seite konnte nicht geladen werden')).toHaveCount(0);
});

test('Daten & Sync stays locked while a restore runs, also after leaving the page', async ({ page }) => {
  await register(page);
  await page.goto('/more');
  await page.getByRole('link', { name: /^Daten & Sync/ }).tap();

  const button = (name: string | RegExp) => page.getByRole('button', { name });
  const restore = button('Aus JSON-Sicherung wiederherstellen');
  const download = page.waitForEvent('download');
  await button(/^JSON-Sicherung/).tap();
  const backup = await (await download).path();

  // The restore syncs first: hold that request.
  await expect(button('Jetzt synchronisieren')).toBeEnabled();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/sync/**', async (route) => {
    await held;
    await route.continue();
  });
  const chooser = page.waitForEvent('filechooser');
  await restore.tap();
  await (await chooser).setFiles(backup);
  await expect(restore).toHaveAttribute('aria-busy', 'true');

  // Back and in again inside the app: a reload would end the restore.
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Mehr' })).toBeVisible();
  await page.getByRole('link', { name: /^Daten & Sync/ }).tap();
  await expect(restore).toHaveAttribute('aria-busy', 'true');
  await expect(button('Jetzt synchronisieren')).toBeDisabled();
  await expect(button('Alles neu vom Server laden')).toBeDisabled();
  await expect(button(/^JSON-Sicherung/)).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath('locked.png'), fullPage: true });

  release();
  await expect(page.getByText(/Datensätze wiederhergestellt/)).toBeVisible();
  await expect(restore).toBeEnabled();
  await expect(button('Jetzt synchronisieren')).toBeEnabled();
});
