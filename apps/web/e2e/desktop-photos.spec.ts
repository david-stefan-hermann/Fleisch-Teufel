import { expect, test, type Page } from '@playwright/test';
import { createAccount } from './account';
import { deskAccount, navLink, toast } from './deskAccount';

test.use({ viewport: { width: 1440, height: 900 } });

/** Artificial pictures: a plain area with a number. */
async function pictures(page: Page, count: number) {
  const urls = await page.evaluate(
    (n) =>
      Array.from({ length: n }, (_, i) => {
        const canvas = document.createElement('canvas');
        canvas.width = 600;
        canvas.height = 800;
        const g = canvas.getContext('2d')!;
        g.fillStyle = `hsl(${i * 70} 50% 45%)`;
        g.fillRect(0, 0, 600, 800);
        g.fillStyle = 'white';
        g.font = '200px sans-serif';
        g.fillText(String(i + 1), 220, 450);
        return canvas.toDataURL('image/jpeg', 0.8);
      }),
    count,
  );
  return urls.map((url, i) => ({
    name: `bild-${i + 1}.jpg`,
    mimeType: 'image/jpeg',
    buffer: Buffer.from(url.split(',')[1]!, 'base64'),
    // Days apart, so the comparison has two of them.
    lastModified: Date.now() - (count - i) * 86_400_000,
  }));
}

async function upload(page: Page, count: number) {
  const files = await pictures(page, count);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Fotos hochladen' }).first().click();
  // The file date travels only with a real File.
  const input = await chooser;
  await input.element().evaluate(
    (el, list) => {
      const data = new DataTransfer();
      for (const f of list) {
        const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], f.name, { type: 'image/jpeg', lastModified: f.lastModified }));
      }
      (el as HTMLInputElement).files = data.files;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    },
    files.map((f) => ({ name: f.name, data: f.buffer.toString('base64'), lastModified: f.lastModified })),
  );
}

const tiles = (page: Page) => page.getByRole('button', { name: /^Foto .* öffnen$/ });

test('all photos: upload, pose and back, delete several and back, a held Delete key deletes once', async ({
  page,
}) => {
  await deskAccount(page, 0);
  await page.goto('/progress/photos');
  await expect(page.getByRole('heading', { level: 1, name: 'Alle Fotos' })).toBeVisible();
  await expect(navLink(page, 'Fotos')).toHaveAttribute('aria-current', 'page');
  await upload(page, 4);
  await expect(tiles(page)).toHaveCount(4);
  await expect(page.getByText('4 von 4 gesichert')).toBeVisible({ timeout: 30_000 });
  // Nothing about a photo goes into the address.
  await tiles(page).first().click();
  const big = page.getByRole('dialog');
  await expect(big.getByRole('region', { name: 'Großansicht' })).toBeVisible();
  expect(new URL(page.url()).search).toBe('');

  // The pose, and back.
  const pose = big.getByRole('group', { name: 'Pose wählen' }).getByRole('button', { name: 'Vorne' });
  await pose.click();
  await expect(pose).toHaveAttribute('aria-pressed', 'true');
  await toast(page, 'Pose geändert').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(pose).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(big).toHaveCount(0);

  // Several, marked with Ctrl, deleted and back.
  await tiles(page)
    .nth(0)
    .click({ modifiers: ['Control'] });
  await tiles(page)
    .nth(1)
    .click({ modifiers: ['Control'] });
  await expect(page.getByText('2 ausgewählt')).toBeVisible();
  await page.getByRole('button', { name: 'Aktionen für alle Fotos' }).click();
  await page.getByRole('menuitem', { name: 'Löschen' }).click();
  await expect(tiles(page)).toHaveCount(2);
  await toast(page, '2 Fotos gelöscht').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(tiles(page)).toHaveCount(4);

  // A held key: one photo, not one per repeat.
  await tiles(page).first().focus();
  await page.keyboard.down('Delete');
  await page.keyboard.down('Delete');
  await page.keyboard.down('Delete');
  await page.keyboard.up('Delete');
  await expect(tiles(page)).toHaveCount(3);
  await page.waitForTimeout(500);
  await expect(tiles(page)).toHaveCount(3);
  // The focus went on to the next photo; after the last one it goes back to the one before.
  await expect(tiles(page).first()).toBeFocused();
  await tiles(page).last().focus();
  await page.keyboard.press('Delete');
  await expect(tiles(page)).toHaveCount(2);
  await expect(tiles(page).last()).toBeFocused();
});

test('comparison and time lapse: two chosen photos, no ids in the address, narrow leads to the phone page', async ({
  page,
}) => {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await createAccount(page, 'photos');
  await page.goto('/photos');
  await expect(page.getByText('Noch keine Fotos')).toBeVisible();
  await upload(page, 3);
  const a = page.getByRole('img', { name: /^Foto A, / });
  const b = page.getByRole('img', { name: /^Foto B, / });
  await expect(a).toBeVisible();
  await expect(b).toBeVisible();
  // All three are stored once the strip has three days.
  await expect(page.getByRole('slider', { name: 'Foto A' })).toHaveAttribute('aria-valuemax', '2');
  const first = await a.getAttribute('aria-label');
  // Mark A is moved on by the keyboard.
  await page.getByRole('slider', { name: 'Foto A' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(a).not.toHaveAttribute('aria-label', first!);
  await page.getByRole('radio', { name: 'Schieber' }).click();
  await expect(page.getByTestId('compare-slider')).toBeVisible();
  await page.getByRole('radio', { name: 'Zeitraffer' }).click();
  await expect(page.getByTestId('timelapse-count')).toHaveText('1 von 3');
  await page.getByRole('button', { name: 'Abspielen' }).click();
  await expect(page.getByTestId('timelapse-count')).toHaveText('3 von 3', { timeout: 10_000 });
  expect(new URL(page.url()).search).toBe('');
  // Back takes the view back.
  await page.goBack();
  await expect(page.getByRole('slider', { name: 'Foto B' })).toBeVisible();

  // From "Alle Fotos": two chosen photos are compared.
  await page.getByRole('link', { name: 'Alle Fotos' }).click();
  await expect(tiles(page)).toHaveCount(3);
  await tiles(page)
    .nth(0)
    .click({ modifiers: ['Control'] });
  await tiles(page)
    .nth(2)
    .click({ modifiers: ['Control'] });
  await page.getByRole('button', { name: 'Aktionen für alle Fotos' }).click();
  await page.getByRole('menuitem', { name: 'Auswahl vergleichen' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/photos' && url.search === '');
  await expect(a).toHaveAttribute('aria-label', first!);

  await page.setViewportSize({ width: 800, height: 900 });
  await expect(page).toHaveURL((url) => url.pathname === '/progress/photos');
  await expect(page.getByRole('heading', { level: 1, name: 'Fotos' })).toBeVisible();
});

/** Files dragged in from outside: a real `DataTransfer` with `File` objects, fired on the page. */
async function dragFiles(page: Page, count: number, extra: string[] = []) {
  const files = await pictures(page, count);
  return page.evaluateHandle(
    ({ list, names }) => {
      const data = new DataTransfer();
      for (const f of list) {
        const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], f.name, { type: 'image/jpeg', lastModified: f.lastModified }));
      }
      for (const name of names) data.items.add(new File(['x'], name, { type: 'text/plain' }));
      return data;
    },
    {
      list: files.map((f) => ({
        name: f.name,
        data: f.buffer.toString('base64'),
        lastModified: f.lastModified,
      })),
      names: extra,
    },
  );
}

test('photos dragged onto either photo page are uploaded, what is no image is refused', async ({ page }) => {
  await deskAccount(page, 0);
  const state = page.getByText('Fotos hier ablegen');

  // Without any photo yet; the images of a mixed drop are taken.
  await page.goto('/photos');
  await expect(page.getByText('Noch keine Fotos')).toBeVisible();
  let dataTransfer = await dragFiles(page, 2, ['notiz.txt']);
  await page.dispatchEvent('main', 'dragenter', { dataTransfer });
  await expect(state).toBeVisible();
  await page.dispatchEvent('main', 'dragleave', { dataTransfer });
  await expect(state).toHaveCount(0);
  await page.dispatchEvent('main', 'dragenter', { dataTransfer });
  await page.dispatchEvent('main', 'drop', { dataTransfer });
  await expect(state).toHaveCount(0);
  await expect(toast(page, 'Nur Bilder können hochgeladen werden')).toBeVisible();
  // Two days: both are stored once the comparison has two to move between.
  await expect(page.getByRole('slider', { name: 'Foto A' })).toHaveAttribute('aria-valuemax', '1');
  await expect(page).toHaveURL(/\/photos$/);

  // "Alle Fotos": beside the content, on the navigation, the page takes them too.
  await page.goto('/progress/photos');
  await expect(tiles(page)).toHaveCount(2);
  dataTransfer = await dragFiles(page, 1);
  await page.dispatchEvent('nav', 'dragenter', { dataTransfer });
  await expect(state).toBeVisible();
  await page.dispatchEvent('nav', 'drop', { dataTransfer });
  await expect(tiles(page)).toHaveCount(3);
  await expect(page.getByText('1 von 1 gesichert')).toBeVisible({ timeout: 30_000 });
});
