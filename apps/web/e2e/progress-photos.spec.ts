import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { pickFromHead } from './headMenu';

const FIXTURES = resolve(import.meta.dirname, '../test/fixtures/exif');

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`photos-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

/**
 * Picks files in the library dialog "Fotos hochladen" opens: the item of the photos card's ⋯ on the progress
 * page (`card`), else the button of the page.
 */
async function upload(page: Page, files: string[], { card = false } = {}) {
  const chooser = page.waitForEvent('filechooser');
  if (card) await pickFromHead(page, 'Aktionen für Fotos', 'Fotos hochladen', { how: 'tap' });
  else await page.getByRole('button', { name: 'Fotos hochladen' }).first().click();
  await (await chooser).setFiles(files.map((f) => resolve(FIXTURES, f)));
}

/** A finger resting on `from` for `holdMs`, then moving to `to` and lifting (CDP touch events). */
async function pressAndDrag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  holdMs = 600,
) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  await page.waitForTimeout(holdMs);
  for (let i = 1; i <= 10; i++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10 }],
    });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

const middle = (b: { x: number; y: number; width: number; height: number }) => ({
  x: b.x + b.width / 2,
  y: b.y + b.height / 2,
});

test('progress photos: upload, saved, blurred until revealed, time, pose, delete with undo', async ({
  page,
}) => {
  await register(page);
  await page.goto('/progress');
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Fotos' }) });
  await expect(section).toBeVisible();

  // One photo with an EXIF date, one without (its file date counts).
  await upload(page, ['jpeg-exif-be.jpg', 'jpeg-no-exif.jpg'], { card: true });
  await expect(page).toHaveURL(/\/progress\/photos$/);
  await expect(page.getByRole('link', { name: 'Sa. 28.11. · 07:42' })).toBeVisible();
  await expect(page.getByText('Dateidatum')).toBeVisible();
  await expect(page.getByText('Gesichert', { exact: true })).toHaveCount(2, { timeout: 15_000 });
  await expect(page.getByText('2 von 2 gesichert')).toBeVisible();

  // On the progress page the photos are blurred until "Fotos zeigen" of the card's ⋯ reveals them.
  await page.goto('/progress');
  await expect(section.getByRole('img', { name: 'Foto verborgen' })).toHaveCount(2);
  await pickFromHead(page, 'Aktionen für Fotos', 'Fotos zeigen', { scope: section, how: 'tap' });
  await expect(section.getByRole('img', { name: 'Foto vom 28.11.' })).toBeVisible();
  await expect(section.getByRole('link', { name: 'Alle Fotos (2)' })).toBeVisible();

  // The photo: sharp, saved, the time from EXIF.
  await section.getByRole('link', { name: /28\.11\./ }).click();
  await expect(page).toHaveURL(/\/progress\/photos\/[0-9a-f-]+$/);
  await expect(page.getByText('Gesichert', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tag und Uhrzeit: Sa. 28.11. · 07:42' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tag und Uhrzeit' });
  await expect(dialog.getByText('Laut Foto: Sa. 28.11. 2026, 07:42')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
  await expect(dialog.getByLabel('Uhrzeit')).toHaveValue('07:42');
  await dialog.getByLabel('Uhrzeit').fill('09:42');
  await dialog.getByLabel('Tag').fill('2026-11-27');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByRole('button', { name: 'Tag und Uhrzeit: Fr. 27.11. · 09:42' })).toBeVisible();

  // Pose: a chip sets it, "+ Pose" makes a new one and sets it at once.
  const poses = page.getByRole('group', { name: 'Pose', exact: true });
  await poses.getByRole('button', { name: 'Hinten' }).click();
  await expect(poses.getByRole('button', { name: 'Hinten' })).toHaveAttribute('aria-pressed', 'true');
  await poses.getByRole('button', { name: 'Pose', exact: true }).click();
  const named = page.getByRole('dialog', { name: 'Neue Pose' });
  await named.getByLabel('Name').fill('Lat-Spread');
  await named.getByRole('button', { name: 'Speichern' }).click();
  await expect(poses.getByRole('button', { name: 'Lat-Spread' })).toHaveAttribute('aria-pressed', 'true');
  await poses.getByRole('button', { name: 'Hinten' }).click();
  await expect(poses.getByRole('button', { name: 'Hinten' })).toHaveAttribute('aria-pressed', 'true');
  const photoUrl = page.url();

  // Mehr → Posen: "Hinten" goes from the list, the photo keeps it.
  await page.goto('/more');
  await page.getByRole('link', { name: /^Posen/ }).click();
  await expect(page).toHaveURL(/\/settings\/poses$/);
  await expect(page.getByText('Lat-Spread')).toBeVisible();
  await page.getByRole('button', { name: '„Hinten“ löschen' }).click();
  await expect(page.getByText('Hinten', { exact: true })).toHaveCount(0);
  await page.goto(photoUrl);
  await expect(poses.getByRole('button', { name: 'Hinten' })).toHaveAttribute('aria-pressed', 'true');
  // Taken off, a deleted pose is no longer offered.
  await poses.getByRole('button', { name: 'Hinten' }).click();
  await expect(poses.getByRole('button', { name: 'Hinten' })).toHaveCount(0);
  await poses.getByRole('button', { name: 'Rücken' }).click();

  // Delete with undo, then for good into the trash. Opened from the list, deleting leads back there: it shows when the
  // undo is written (loading a page right after the tap would cut the write off).
  const link = page.getByRole('link', { name: 'Fr. 27.11. · 09:42' });
  await page.goto('/progress/photos');
  await link.click();
  await page.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Foto gelöscht')).toBeVisible();
  await expect(link).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(link).toBeVisible();
  await page.goto(photoUrl);
  await page.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Foto gelöscht')).toBeVisible();
  await page.goto('/settings/trash');
  const trash = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Fotos' }) });
  await expect(trash.getByText('Fr. 27.11.', { exact: true })).toBeVisible();
  await expect(trash.getByText(/^09:42( · |$)/)).toBeVisible();
  await expect(trash.getByText(/^gelöscht am/)).toBeVisible();
  await expect(trash.getByRole('img', { name: 'Foto verborgen' })).toBeVisible();
  await trash.getByRole('button', { name: /wiederherstellen$/ }).click();
  await expect(page.getByText(/^Foto vom Fr\. 27\.11\. wiederhergestellt$/)).toBeVisible();
});

test('progress photos: one page for all photos and uploads, several get one day together', async ({
  page,
}) => {
  await register(page);
  // The old upload address leads to "Fotos".
  await page.goto('/progress/photos/upload');
  await expect(page).toHaveURL(/\/progress\/photos$/);
  await expect(page.getByText('Noch keine Fotos')).toBeVisible();

  await upload(page, ['jpeg-exif-be.jpg', 'jpeg-no-exif.jpg']);
  await expect(page.getByText('2 von 2 gesichert')).toBeVisible({ timeout: 15_000 });
  const dayLists = page.getByRole('list', { name: /^Fotos vom / });
  await expect(dayLists).toHaveCount(2);

  // A long press marks a photo and starts the selection; moving on marks the rows passed.
  const rows = page.locator('li[data-photo]');
  const [r1, r2] = [(await rows.nth(0).boundingBox())!, (await rows.nth(1).boundingBox())!];
  await pressAndDrag(page, middle(r1), middle(r2));
  await expect(page).toHaveURL(/\/progress\/photos$/);
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2);
  // (The click that may follow the release is dropped for a moment; a finger is never that fast.)
  await page.waitForTimeout(200);
  // A tap on a marked row takes it out again, "Alle" of its day puts it back.
  await page.getByRole('checkbox', { name: 'Sa. 28.11. · 07:42 auswählen' }).click();
  await expect(page.getByRole('button', { name: 'Datum ändern (1)' })).toBeEnabled();
  await page.getByRole('button', { name: 'Sa. 28.11. auswählen' }).click();

  // A day a year back for both; their different times stay.
  await page.getByRole('button', { name: 'Datum ändern (2)' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tag und Uhrzeit' });
  await expect(dialog.getByText('2 Fotos')).toBeVisible();
  await expect(dialog.getByLabel('Uhrzeit')).toHaveValue('');
  await expect(dialog.getByText('unverändert')).toBeVisible();
  await dialog.getByLabel('Tag').fill('2025-11-20');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByText('Tag und Uhrzeit von 2 Fotos geändert')).toBeVisible();
  // The selection ends; both photos sit on one day and keep their times.
  await expect(page.getByRole('button', { name: 'Aktionen für Fotos' })).toBeVisible();
  await expect(dayLists).toHaveCount(1);
  await expect(page.getByRole('list', { name: 'Fotos vom Do. 20.11.' }).getByRole('listitem')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Do. 20.11. · 07:42' })).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(dayLists).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Sa. 28.11. · 07:42' })).toBeVisible();

  // One time for all.
  await pickFromHead(page, 'Aktionen für Fotos', 'Auswählen', { how: 'tap' });
  await expect(page.getByRole('button', { name: 'Datum ändern' })).toBeDisabled();
  for (const box of await page.getByRole('checkbox').all()) await box.click();
  await page.getByRole('button', { name: 'Datum ändern (2)' }).click();
  await dialog.getByLabel('Tag').fill('2026-11-28');
  await dialog.getByLabel('Uhrzeit').fill('08:00');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByRole('link', { name: 'Sa. 28.11. · 08:00' })).toHaveCount(2);

  // Several deleted at once, with undo.
  await pickFromHead(page, 'Aktionen für Fotos', 'Auswählen', { how: 'tap' });
  for (const box of await page.getByRole('checkbox').all()) await box.click();
  await page.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('2 Fotos gelöscht')).toBeVisible();
  await expect(page.getByText('Noch keine Fotos')).toBeVisible();
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: '2 Fotos gelöscht' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(page.getByRole('link', { name: 'Sa. 28.11. · 08:00' })).toHaveCount(2);
});
