import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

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

/** Picks files in the library dialog the "+" of the photos opens. */
async function upload(page: Page, files: string[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Fotos hochladen' }).first().click();
  await (await chooser).setFiles(files.map((f) => resolve(FIXTURES, f)));
}

/** Drags a wheel by touch (CDP touch events, like a finger): `rows` up means later values. */
async function turnByTouch(page: Page, wheel: ReturnType<Page['getByRole']>, rows: number) {
  const box = (await wheel.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  const y0 = box.y + box.height / 2 + 20;
  const y1 = y0 - rows * 44;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 12; i++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 12 }],
    });
  await page.waitForTimeout(250);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('progress photos: upload, saved, blurred until revealed, time, pose, delete with undo', async ({
  page,
}) => {
  await register(page);
  await page.goto('/progress');
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Fotos' }) });
  await expect(section).toBeVisible();

  // One photo with an EXIF date, one without (its file date counts).
  await upload(page, ['jpeg-exif-be.jpg', 'jpeg-no-exif.jpg']);
  await expect(page).toHaveURL(/\/progress\/photos$/);
  await expect(page.getByRole('link', { name: 'Sa. 28.11. · 07:42' })).toBeVisible();
  await expect(page.getByText('Dateidatum')).toBeVisible();
  await expect(page.getByText('Gesichert', { exact: true })).toHaveCount(2, { timeout: 15_000 });
  await expect(page.getByText('2 von 2 gesichert')).toBeVisible();

  // On the progress page the photos are blurred until the eye reveals them.
  await page.goto('/progress');
  await expect(section.getByRole('img', { name: 'Foto verborgen' })).toHaveCount(2);
  await section.getByRole('button', { name: 'Fotos zeigen' }).click();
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
  const hour = dialog.getByRole('listbox', { name: 'Stunde' });
  await turnByTouch(page, hour, 2);
  await expect(hour.getByRole('option', { selected: true })).toHaveText('09');
  const day = dialog.getByRole('listbox', { name: 'Tag' });
  await day.focus();
  await day.press('ArrowUp');
  await expect(day.getByRole('option', { selected: true })).toHaveText('Fr. 27.11.');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByRole('button', { name: 'Tag und Uhrzeit: Fr. 27.11. · 09:42' })).toBeVisible();

  // Pose: a chip sets it, "+ Pose" makes a new one and sets it at once.
  const poses = page.getByRole('group', { name: 'Pose' });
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
  await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Hinten', { exact: true })).toHaveCount(0);
  await page.goto(photoUrl);
  await expect(poses.getByRole('button', { name: 'Hinten' })).toHaveAttribute('aria-pressed', 'true');
  // Taken off, a deleted pose is no longer offered.
  await poses.getByRole('button', { name: 'Hinten' }).click();
  await expect(poses.getByRole('button', { name: 'Hinten' })).toHaveCount(0);
  await poses.getByRole('button', { name: 'Rücken' }).click();

  // Delete with undo, then for good into the trash.
  await page.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Foto gelöscht')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.goto('/progress/photos');
  await expect(page.getByRole('link', { name: 'Fr. 27.11. · 09:42' })).toBeVisible();
  await page.goto(photoUrl);
  await page.getByRole('button', { name: 'Löschen' }).click();
  await page.goto('/settings/trash');
  const trash = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Fotos' }) });
  await expect(trash.getByText('Fr. 27.11. · 09:42')).toBeVisible();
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

  // Select both (one by its row, one by "Alle" of its day) and give them one day.
  await page.getByRole('button', { name: 'Auswählen' }).click();
  await expect(page.getByRole('button', { name: 'Tag ändern' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Sa. 28.11. · 07:42 auswählen' }).click();
  await expect(page.getByRole('button', { name: 'Tag ändern (1)' })).toBeEnabled();
  await page.getByRole('button', { name: /^\S+ \d\d\.\d\d\. auswählen$/ }).click();
  await page.getByRole('button', { name: 'Tag ändern (2)' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tag' });
  await expect(dialog.getByText('2 Fotos, die Uhrzeiten bleiben')).toBeVisible();
  const day = dialog.getByRole('listbox', { name: 'Tag' });
  await day.focus();
  await day.press('ArrowUp');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByText('Tag von 2 Fotos geändert')).toBeVisible();
  // The selection ends; both photos sit on one day and keep their times.
  await expect(page.getByRole('button', { name: 'Auswählen' })).toBeVisible();
  await expect(dayLists).toHaveCount(1);
  await expect(dayLists.first().getByRole('listitem')).toHaveCount(2);
  await expect(page.getByRole('link', { name: /· 07:42$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(dayLists).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Sa. 28.11. · 07:42' })).toBeVisible();

  // Several deleted at once, with undo.
  await page.getByRole('button', { name: 'Auswählen' }).click();
  for (const box of await page.getByRole('checkbox').all()) await box.click();
  await page.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('2 Fotos gelöscht')).toBeVisible();
  await expect(page.getByText('Noch keine Fotos')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(dayLists).toHaveCount(2);
});
