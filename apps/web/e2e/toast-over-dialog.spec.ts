import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * A toast stays usable by a finger while a Radix dialog is open or closing: the dialog sets
 * `pointer-events: none` on `body` (sonner issue 667), which the toaster would inherit. Real touch
 * events (CDP), Chromium at iPhone size.
 */

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

async function touchTools(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  return {
    async tap(x: number, y: number) {
      await touch('touchStart', x, y);
      await touch('touchEnd');
    },
    async swipe(x0: number, y0: number, x1: number, y1: number) {
      await touch('touchStart', x0, y0);
      for (let i = 1; i <= 8; i++) {
        await touch('touchMove', x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
        await page.waitForTimeout(16);
      }
      await touch('touchEnd');
    },
  };
}

/**
 * The box of a toast's control once the toast stands still: sonner slides a new toast up from below for
 * 400 ms, from where the tab bar lies, so a box read at its first frame sends the tap to the tab bar. A
 * finger aims where it sees the toast, after it came in (a person needs more than those 400 ms to read it
 * and reach for it), so the test waits for the same: two reads 100 ms apart that agree.
 */
async function restingBox(control: Locator) {
  let last = await control.boundingBox();
  for (let i = 0; i < 30; i++) {
    await control.page().waitForTimeout(100);
    const now = await control.boundingBox();
    if (now && last && now.x === last.x && now.y === last.y) return now;
    last = now;
  }
  throw new Error('the toast never came to rest');
}

const weightRow = (page: Page) => page.getByRole('button', { name: /^\d+\.\d+\.\d{4} 84,5 kg$/ });

/** Logs a weight, then deletes it by the trash in its dialog: the undo toast "Gewicht gelöscht". */
async function logAndDelete(page: Page) {
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await dialog.getByLabel('Genauer Wert').fill('84,5');
  await dialog.getByRole('button', { name: 'Eintragen' }).click();
  await expect(page.getByText('84,5 kg eingetragen')).toBeVisible();
  await weightRow(page).click();
  await page
    .getByRole('dialog', { name: 'Gewicht ändern' })
    .getByRole('button', { name: 'Gewicht löschen' })
    .click();
  return page.locator('[data-sonner-toast]').filter({ hasText: 'Gewicht gelöscht' });
}

test('the undo toast takes a finger while a dialog is open over the page', async ({ page }) => {
  await register(page);
  const { tap } = await touchTools(page);
  const toast = await logAndDelete(page);
  await expect(toast).toBeVisible();
  // A dialog opened while the toast is still there: "Rückgängig" still undoes, by a finger.
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).toBe('none');
  const undo = await restingBox(toast.getByRole('button', { name: 'Rückgängig' }));
  await tap(undo.x + undo.width / 2, undo.y + undo.height / 2);
  await expect(toast).toHaveCount(0);
  // The tap on the toast is no tap outside the dialog: the dialog stays open.
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(weightRow(page)).toBeVisible();
});

test('a toast over an open dialog swipes away sideways', async ({ page }) => {
  await register(page);
  const { swipe } = await touchTools(page);
  const toast = await logAndDelete(page);
  await expect(toast).toBeVisible();
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await expect(dialog).toBeVisible();
  const box = await restingBox(toast);
  const y = box.y + box.height / 2;
  await swipe(box.x + 40, y, box.x + box.width - 10, y);
  await expect(toast).toHaveCount(0);
  await expect(dialog).toBeVisible();
});

test('the undo toast takes a finger right after the dialog that deleted closes', async ({ page }) => {
  await register(page);
  const { tap } = await touchTools(page);
  const toast = await logAndDelete(page);
  await expect(toast).toBeVisible();
  const box = await restingBox(toast.getByRole('button', { name: 'Rückgängig' }));
  await tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(toast).toHaveCount(0);
  await expect(weightRow(page)).toBeVisible();
});

test('a leaving toast takes no tap meant for the bar it slides over', async ({ page }) => {
  await register(page);
  const { tap } = await touchTools(page);
  const toast = await logAndDelete(page);
  await expect(toast).toBeVisible();
  const undo = await restingBox(toast.getByRole('button', { name: 'Rückgängig' }));
  const more = (await page.getByRole('navigation').last().getByRole('link', { name: 'Mehr' }).boundingBox())!;
  const [x, y] = [more.x + more.width / 2, more.y + more.height / 2];
  await tap(undo.x + undo.width / 2, undo.y + undo.height / 2);
  // It fades out while it slides down over the bar: the tap comes as soon as it has reached the tab (sonner lays a
  // `::before` of twice its height around a toast that leaves). Gone already on a slow machine: the tap counts as well.
  await page.waitForFunction((y) => {
    const leaving = document.querySelector('[data-sonner-toast]')?.getBoundingClientRect();
    return !leaving || leaving.bottom + leaving.height / 2 > y + 4;
  }, y);
  await tap(x, y);
  await expect(page).toHaveURL(/\/more$/);
});
