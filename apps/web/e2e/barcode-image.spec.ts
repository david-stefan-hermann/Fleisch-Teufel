import { expect, test, type Page } from '@playwright/test';
import { createAccount } from './account';

const CODE = '4006040123453';
const MISSING = `Offline: ${CODE} ist noch nicht auf dem Gerät`;

/** A picture drawn here: white, with the EAN-13 of `code` when one is given (no product photo needed). */
async function picture(page: Page, name: string, code?: string) {
  const url = await page.evaluate((code) => {
    const L = [
      '0001101',
      '0011001',
      '0010011',
      '0111101',
      '0100011',
      '0110001',
      '0101111',
      '0111011',
      '0110111',
      '0001011',
    ];
    const PARITY = [
      'LLLLLL',
      'LLGLGG',
      'LLGGLG',
      'LLGGGL',
      'LGLLGG',
      'LGGLLG',
      'LGGGLL',
      'LGLGLG',
      'LGLGGL',
      'LGGLGL',
    ];
    const flip = (bits: string) => bits.replace(/./g, (b) => (b === '1' ? '0' : '1'));
    const canvas = document.createElement('canvas');
    // Larger than the 1600 px the detection scales a picture down to.
    canvas.width = 2400;
    canvas.height = 1800;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    if (code) {
      const d = [...code].map(Number);
      const left = d
        .slice(1, 7)
        .map((n, i) => (PARITY[d[0]!]![i] === 'L' ? L[n]! : [...flip(L[n]!)].reverse().join('')));
      const bits = `101${left.join('')}01010${d
        .slice(7)
        .map((n) => flip(L[n]!))
        .join('')}101`;
      g.fillStyle = '#000';
      [...bits].forEach((b, i) => b === '1' && g.fillRect(440 + i * 16, 500, 16, 800));
    }
    return canvas.toDataURL('image/png');
  }, code);
  return { name, mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1]!, 'base64') };
}

async function register(page: Page) {
  await page.context().addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
    // No camera in either engine: the picture is the way in.
    if (navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.route('**/api/ai/status', (r) => r.fulfill({ json: { enabled: false, model: null } }));
  await createAccount(page);
}

async function choose(page: Page, file: Awaited<ReturnType<typeof picture>>) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Aus Mediathek' }).click();
  await (await chooser).setFiles(file);
}

test('scan page: a picture without a code says so, one with a code is looked up', async ({ page }) => {
  await register(page);
  await page.route('**/api/foods/barcode/**', (r) =>
    r.fulfill({ status: 404, json: { error: 'not_found' } }),
  );
  await page.goto('/scan?meal=1');
  await choose(page, await picture(page, 'leer.png'));
  await expect(page.getByText('Kein Barcode im Bild erkannt')).toBeVisible();
  await expect(page.getByLabel('Code eingeben')).toBeEnabled();
  await choose(page, await picture(page, 'code.png', CODE));
  await expect(page.getByText(`Produkt ${CODE} unbekannt`)).toBeVisible();
});

test('scan page: the picture is read without a connection', async ({ page, context }) => {
  await register(page);
  await page.goto('/scan?meal=1');
  // The page must be in the service worker's hands: the detection's wasm comes from its precache.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const file = await picture(page, 'code.png', CODE);
  await context.setOffline(true);
  await choose(page, file);
  await expect(page.getByText(MISSING)).toBeVisible();
});

test('custom food: the sheet takes the barcode from a picture', async ({ page }) => {
  await register(page);
  await page.goto('/custom-food/new');
  await page.getByRole('button', { name: 'Barcode scannen' }).click();
  await choose(page, await picture(page, 'code.png', CODE));
  await expect(page.getByLabel('Barcode (optional)')).toHaveValue(CODE);
  await expect(page.getByRole('dialog', { name: 'Barcode scannen' })).toHaveCount(0);
});
