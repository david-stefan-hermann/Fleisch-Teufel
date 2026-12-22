import { expect, test } from '@playwright/test';
import { appDay, shiftDay } from './days';
import { pickFromHead } from './headMenu';
import { expectQuickEntrySaved } from './quickEntry';

test('Tag teilen: dialog with defaults, a PNG of the day goes to the share sheet', async ({ page }) => {
  await page.context().addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
    // Stub the Web Share API: remember what would go to the share sheet.
    const w = window as unknown as { __shared?: { name: string; type: string; size: number }[] };
    w.__shared = [];
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        for (const f of data.files ?? []) w.__shared!.push({ name: f.name, type: f.type, size: f.size });
      },
    });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(`share-${Date.now()}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);

  await page.goto('/photo?form=1&meal=0');
  await page.getByLabel('Was hast du gegessen?').fill('Croissant');
  await page.getByLabel('Kalorien').fill('230');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(page.getByText('Croissant', { exact: true })).toBeVisible();

  // Head: the cloud first, the one ⋯ last; "Tag teilen" is its item (the clipboard group sits above it while
  // something is copied).
  const headerButtons = page.getByRole('banner').getByRole('button');
  await expect(headerButtons.last()).toHaveAccessibleName('Aktionen für den Tag');
  const cloud = page.getByRole('banner').getByRole('button', { name: /synchronisiert/i });
  expect((await cloud.boundingBox())!.x).toBeLessThan(
    (await page.getByRole('button', { name: 'Aktionen für den Tag' }).boundingBox())!.x,
  );
  // A tap on the cloud shows the loading animation for at least a second, then the state again.
  await cloud.click();
  const spinning = page.getByRole('banner').getByRole('button', { name: 'Synchronisiere…' });
  await expect(spinning).toBeVisible();
  await page.waitForTimeout(700);
  await expect(spinning).toBeVisible();
  await expect(page.getByRole('banner').getByRole('button', { name: /^Synchronisiert/ })).toBeVisible();

  // The picture shows each meal with its time above it, like the diary (watched while it is built).
  const time = await page.locator('[data-meal] input[aria-label*="Uhrzeit ändern"]').first().inputValue();
  expect(time).toMatch(/^\d\d:\d\d$/);
  await page.evaluate((time) => {
    const w = window as unknown as { __mealInImage?: boolean };
    w.__mealInImage = false;
    new MutationObserver(() => {
      const text = document.querySelector('body > div[style*="-10000px"]')?.textContent ?? '';
      // A meal logged before the day start carries "Nacht auf <Tag>" between time and name.
      const at = text.indexOf(time!);
      if (at >= 0 && text.slice(at, at + 40).includes('Frühstück')) w.__mealInImage = true;
    }).observe(document.body, { childList: true, subtree: true });
  }, time);

  await pickFromHead(page, 'Aktionen für den Tag', 'Tag teilen', { how: 'tap' });
  const dialog = page.getByRole('dialog', { name: 'Tag teilen' });
  await expect(dialog.getByRole('checkbox', { name: 'Essen' })).toBeChecked();
  // No training and no note that day: both are disabled and say why.
  await expect(dialog.getByRole('checkbox', { name: /Training/ })).toBeDisabled();
  await expect(dialog.getByText('Kein Training eingetragen')).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /Notiz/ })).toBeDisabled();
  // Without any part there is nothing to share.
  await dialog.getByRole('checkbox', { name: 'Essen' }).click();
  await expect(dialog.getByRole('button', { name: 'Teilen' })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Essen' }).click();

  await dialog.getByRole('button', { name: 'Teilen' }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });
  const today = await appDay(page);
  const shared = await page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared);
  expect(shared).toEqual([
    { name: `fleisch-teufel_tagebuch_${today}.png`, type: 'image/png', size: expect.any(Number) },
  ]);
  expect((shared[0] as { size: number }).size).toBeGreaterThan(5_000);
  expect(await page.evaluate(() => (window as unknown as { __mealInImage: boolean }).__mealInImage)).toBe(
    true,
  );

  // Steps from Apple Health count as training: with them the part can be chosen, and the picture
  // carries the steps row (rendered off screen, watched while it is built).
  await page.evaluate(async (date) => {
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        records: [
          {
            table: 'exerciseEntries',
            data: {
              id: `s:${date}`,
              updatedAt: Date.now() - 1_000,
              deleted: false,
              date,
              typeKey: 'steps',
              name: 'Schritte',
              minutes: 76,
              intensity: 'moderate',
              met: 3.5,
              weightKg: 75,
              kcal: 166,
              loggedAt: Date.now() - 1_000,
              steps: 7_654,
              distanceM: 5_400,
            },
          },
        ],
      }),
    });
    if (!r.ok) throw new Error(`push ${r.status}`);
  }, today);
  await page.reload();
  await expect(page.getByRole('link', { name: '7.654 Schritte' })).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __stepsInImage?: boolean };
    w.__stepsInImage = false;
    new MutationObserver(() => {
      if (document.querySelector('body > div[style*="-10000px"]')?.textContent?.includes('7.654 Schritte'))
        w.__stepsInImage = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await pickFromHead(page, 'Aktionen für den Tag', 'Tag teilen', { how: 'tap' });
  await expect(dialog.getByRole('checkbox', { name: /Training/ })).toBeEnabled();
  await dialog.getByRole('checkbox', { name: /Training/ }).click();
  await dialog.getByRole('button', { name: 'Teilen' }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { __stepsInImage: boolean }).__stepsInImage)).toBe(
    true,
  );

  // Switching days keeps exactly one note card (the dialog once shared the note card's key, and
  // siblings with the same key left the cards of other days behind).
  await shiftDay(page, -1);
  await shiftDay(page, -1);
  await shiftDay(page, 1);
  await shiftDay(page, 1);
  await expect(page.getByText('Croissant', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Notiz' })).toHaveCount(1);
});
