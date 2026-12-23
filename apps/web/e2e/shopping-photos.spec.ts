import { expect, test, type Page } from '@playwright/test';
import { glide, lift, middle, preview } from './finger';
import {
  expectHeadStill,
  expectNoKeyboard,
  expectOnKeyboard,
  fakeKeyboard,
  touch,
  watchFrames,
} from './keyboard';
import {
  checked,
  choose,
  doubleLines,
  entry,
  expectOrder,
  field,
  group,
  newList,
  register,
  row,
  secondDevice,
  send,
  shot,
  toast,
  toasts,
} from './shoppingPage';
import { smallTargets } from './tapTargets';

/**
 * Shopping lists, second half, with a finger and in both engines: photos of entries (picked, sent, moved, without a
 * network, on a second device), the food search for a list, sorting with the AI (faked) and the accesses of programs.
 */

test.describe.configure({ mode: 'parallel', timeout: 120_000 });

type Upload = { name: string; mimeType: string; buffer: Buffer };

/** Pictures with a number, as large as a phone takes them when asked for. */
async function pictures(page: Page, count: number, [w, h] = [800, 600]): Promise<Upload[]> {
  const list = await page.evaluate(
    async ({ count, w, h }) => {
      const out: string[] = [];
      for (let i = 0; i < count; i++) {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [w, h];
        const g = canvas.getContext('2d')!;
        g.fillStyle = `hsl(${(i * 77) % 360} 60% 40%)`;
        g.fillRect(0, 0, w, h);
        g.fillStyle = 'white';
        g.font = `bold ${h / 2}px sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(i + 1), w / 2, h / 2);
        out.push(canvas.toDataURL('image/jpeg', 0.9).split(',')[1]!);
        canvas.width = 0;
      }
      return out;
    },
    { count, w, h },
  );
  return list.map((data, i) => ({
    name: `foto-${i + 1}.jpg`,
    mimeType: 'image/jpeg',
    buffer: Buffer.from(data, 'base64'),
  }));
}

const waiting = (page: Page) => page.getByRole('button', { name: /^Foto \d+ entfernen$/ });
const reading = (page: Page) => page.getByText('Foto wird gelesen');
const picture = (page: Page, text: string) =>
  page.getByRole('button', { name: new RegExp(`von „${text}“$`) });
const thumb = (page: Page, text: string, n: number) =>
  row(page, text).getByRole('button', { name: `Foto ${n} groß anzeigen` });

/** Through the plus of the field, as a person does it: the menu, then the picker of the system. */
async function pick(page: Page, files: Upload[], item = 'Fotos') {
  const before = await waiting(page).count();
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: item, exact: true }).tap(),
  ]);
  await chooser.setFiles(files);
  await expect(waiting(page)).toHaveCount(before + files.length, { timeout: 60_000 });
  await expect(reading(page)).toHaveCount(0);
}

test('photos: picked, sent, big, dragged, chosen, moved and deleted', async ({ page }) => {
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier']);
  const files = await pictures(page, 3);
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
  await expect(page.getByRole('menuitem')).toHaveText(['Fotos', 'Kamera', 'Dateien', 'Suchen']);
  await shot(page, 'plus-menu');
  // The toast of the entries just added lies in the same place: the menu stands above it.
  await expect(toasts(page).first()).toBeVisible();
  expect(
    await page.getByRole('menuitem').evaluateAll((items) =>
      items.map((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    ),
  ).toEqual([true, true, true, true]);
  await page.keyboard.press('Escape');
  await pick(page, files);
  await shot(page, 'waiting');
  expect(await smallTargets(page)).toEqual([]);
  // Parked while an entry is changed.
  await entry(page, 'Brot').tap();
  await expect(waiting(page)).toHaveCount(0);
  await shot(page, 'parked');
  await page.getByRole('button', { name: 'Bearbeiten abbrechen' }).tap();
  await expect(waiting(page)).toHaveCount(3);
  await page.reload();
  await expect(waiting(page)).toHaveCount(3);
  await field(page).fill('Käse\nWurst');
  await page.getByRole('button', { name: 'Eintrag anlegen' }).tap();
  await expect(picture(page, 'Käse')).toHaveText('3');
  await expect(picture(page, 'Wurst')).toHaveCount(0);
  await expect(waiting(page)).toHaveCount(0);
  await expect(toasts(page)).toHaveCount(0, { timeout: 20_000 });
  await shot(page, 'sent');

  await picture(page, 'Käse').tap();
  await expect(thumb(page, 'Käse', 3)).toBeVisible();
  await shot(page, 'unfolded');
  expect(await smallTargets(page)).toEqual([]);
  expect(await doubleLines(page)).toEqual([]);

  // Big (`shopping-photo-view.spec.ts` has the gestures): a tap closes it, nothing is deleted there.
  await thumb(page, 'Käse', 1).tap();
  const big = page.getByRole('dialog');
  await expect(big.getByRole('status')).toHaveText('1 von 3');
  await big.getByRole('img', { name: 'Foto 1' }).tap();
  await expect(big).toHaveCount(0);
  await choose(page, 'Aktionen für die Liste', 'Fotos auswählen');
  await row(page, 'Käse').getByRole('button', { name: 'Foto 2 auswählen' }).tap();
  await page.getByRole('button', { name: 'Löschen', exact: true }).tap();
  await expect(picture(page, 'Käse')).toHaveText('2');
  await page.getByRole('button', { name: 'Rückgängig' }).first().tap();
  await expect(picture(page, 'Käse')).toHaveText('3');

  // Dragged onto another entry; beside every entry it returns.
  const hold = async (n: number, to?: { x: number; y: number }) => {
    const { f, x, y } = await lift(page, thumb(page, 'Käse', n), false);
    if (to) {
      await glide(page, f, { x, y }, to);
      await shot(page, 'photo-dragged');
    }
    await f.up(to?.x ?? x, to?.y ?? y);
    await expect(preview(page)).toHaveCount(0);
    await page.waitForTimeout(400);
  };
  const milk = await middle(row(page, 'Milch'));
  await hold(1, { x: 120, y: milk.y });
  await expect(toast(page, 'Foto zu Milch verschoben')).toBeVisible();
  await expect(picture(page, 'Milch')).toBeVisible();
  await expect(picture(page, 'Käse')).toHaveText('2');
  await hold(1, { x: 120, y: (await middle(page.locator('[data-page-head]'))).y });
  await expect(picture(page, 'Käse')).toHaveText('2');

  // Held and let go: photos are chosen, the rows rest.
  await hold(2);
  await expect(page.getByRole('button', { name: /^Foto \d auswählen$/, pressed: true })).toHaveCount(1);
  await expect(field(page)).toHaveCount(0);
  await expect(checked(page)).toHaveCount(0);
  await row(page, 'Käse').getByRole('button', { name: 'Foto 1 auswählen' }).tap();
  await expect(toasts(page)).toHaveCount(0, { timeout: 20_000 });
  await shot(page, 'photo-selection');
  expect(await smallTargets(page)).toEqual([]);
  await page.getByRole('button', { name: 'Verschieben' }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'photo-target');
  await page.getByRole('dialog').getByRole('button', { name: 'Eier' }).tap();
  await expect(toast(page, '2 Fotos zu Eier verschoben')).toBeVisible();
  await expect(picture(page, 'Eier')).toHaveText('2');
  await expect(picture(page, 'Käse')).toHaveCount(0);
  await expect(field(page)).toHaveCount(1);

  // Without a text: "Fotos", gone with its last photo and back with it.
  await pick(page, files.slice(0, 1), 'Kamera');
  await send(page);
  await expect(entry(page, 'Fotos')).toBeVisible();
  await choose(page, 'Aktionen für die Liste', 'Fotos auswählen');
  await row(page, 'Fotos').getByRole('button', { name: 'Foto 1 auswählen' }).tap();
  await page.getByRole('button', { name: 'Löschen', exact: true }).tap();
  await expect(entry(page, 'Fotos')).toHaveCount(0);
  await toasts(page).filter({ hasText: 'Foto gelöscht' }).getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(entry(page, 'Fotos')).toBeVisible();
});

test.describe('with the assistant', () => {
  // In WebKit a request of a page the service worker controls goes past `page.route`.
  test.use({ serviceWorkers: 'block' });

  test('the assistant never lies on a pencil or a circle, also while the list is scrolled', async ({
    page,
  }) => {
    // The E2E server runs without AI.
    await page.route('**/api/info', async (r) => {
      const res = await r.fetch();
      await r.fulfill({
        response: res,
        json: { ...(await res.json()), assistantEnabled: true, voiceEnabled: false },
      });
    });
    await register(page);
    await newList(
      page,
      Array.from({ length: 14 }, (_, i) => `Eintrag ${i + 1}`),
    );
    // Its unfolded photos are the only place on the right with room for the button.
    await pick(page, await pictures(page, 14));
    await field(page).fill('Käse');
    await send(page);
    await picture(page, 'Käse').tap();
    await expect(thumb(page, 'Käse', 14)).toBeAttached();
    await field(page).evaluate((el) => (el as HTMLElement).blur());
    await expect(toasts(page)).toHaveCount(0, { timeout: 20_000 });
    const button = page.locator('.ai-btn');
    const scroll = (by: number) =>
      page.evaluate((by) => {
        document.querySelector('[data-page-shell]')!.scrollTop += by;
      }, by);
    const covered = () =>
      page.evaluate(() => {
        const b = document.querySelector('.ai-btn')?.getBoundingClientRect();
        if (!b) return [];
        return [...document.querySelectorAll('main [data-ai-avoid]')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom;
          })
          .map((el) => el.getAttribute('aria-label'));
      });
    await scroll(1e6);
    await expect(button).toBeVisible();
    await shot(page, 'assistant');
    for (let i = 0; i < 6; i++) {
      await scroll(-70);
      await expect.poll(covered).toEqual([]);
    }
    // Circles from the head to the foot: it goes to the free edge, it is never lost.
    await scroll(-1e6);
    await expect(button).toHaveAttribute('data-edge', 'left');
    await expect.poll(covered).toEqual([]);
    await shot(page, 'assistant-left');
    // Carried back to the right it returns, also in a new start of the app; where there is room it stands on the right.
    const { x, y } = await middle(button);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 260, y - 60, { steps: 8 });
    await page.mouse.up();
    await expect(button).toHaveAttribute('data-edge', 'left');
    await page.reload();
    await expect(button).toHaveAttribute('data-edge', 'left');
    await page.goto('/shopping');
    await expect(button).toHaveAttribute('data-edge', 'right');
  });
});

test('eight large photos and a broken file: the page stays usable', async ({ page }) => {
  await register(page);
  await newList(page, ['Brot']);
  const files = await pictures(page, 8, [4032, 3024]);
  await page.evaluate(() => {
    const w = window as unknown as { __gap: number };
    w.__gap = 0;
    let last = performance.now();
    const tick = () => {
      w.__gap = Math.max(w.__gap, performance.now() - last);
      last = performance.now();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const library = page.locator('input[type=file][accept="image/*"][multiple]');
  await library.setInputFiles([
    ...files.slice(0, 4),
    { name: 'kaputt.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nichts') },
    ...files.slice(4),
  ]);
  await field(page).pressSequentially('Tapete');
  // Sending waits until every photo is there.
  expect(
    await page.evaluate(() => {
      const arrow = document.querySelector<HTMLButtonElement>('button[aria-label="Eintrag anlegen"]')!;
      return document.querySelector('[data-page-footer] [role=status]') === null || arrow.disabled;
    }),
  ).toBe(true);
  await shot(page, 'reading');
  await expect(waiting(page)).toHaveCount(8, { timeout: 90_000 });
  await expect(toast(page, 'Ein Bild konnte nicht gelesen werden')).toBeVisible();
  const gap = await page.evaluate(() => (window as unknown as { __gap: number }).__gap);
  test.info().annotations.push({ type: 'longest frame', description: `${Math.round(gap)} ms` });
  console.log(`${test.info().project.name}: longest frame ${Math.round(gap)} ms`);
  await expect(reading(page)).toHaveCount(0);
  await send(page);
  await expect(picture(page, 'Tapete')).toHaveText('8');
  // Compressed before they are kept.
  const sizes = await page.evaluate(async () => {
    const { name } = (await indexedDB.databases()).find((d) => d.name?.startsWith('ft'))!;
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open(name!);
      r.onsuccess = () => ok(r.result);
    });
    const all = await new Promise<{ bytes: ArrayBuffer }[]>((ok) => {
      const r = db.transaction('photos').objectStore('photos').getAll();
      r.onsuccess = () => ok(r.result as { bytes: ArrayBuffer }[]);
    });
    db.close();
    return all.map((p) => p.bytes.byteLength);
  });
  expect(sizes).toHaveLength(8);
  expect(Math.max(...sizes)).toBeLessThan(400_000);
});

test('the keyboard with waiting photos: head and field stand', async ({ page }) => {
  await fakeKeyboard(page);
  await register(page);
  await newList(
    page,
    Array.from({ length: 20 }, (_, i) => `Eintrag ${i + 1}`),
  );
  await pick(page, await pictures(page, 6));
  const covered = 335.67;
  await watchFrames(page);
  for (let round = 1; round <= 2; round++) {
    await touch(page, field(page));
    await field(page).fill('Eine Zeile\nnoch eine\nund eine dritte');
    await expectOnKeyboard(page, covered);
    await expect(waiting(page).first()).toBeInViewport();
    await shot(page, `keyboard-${round}`);
    await field(page).evaluate((el) => (el as HTMLElement).blur());
    await expectNoKeyboard(page);
  }
  await touch(page, field(page));
  await expectOnKeyboard(page, covered);
  await touch(page, page.getByRole('button', { name: 'Eintrag anlegen' }));
  await expect(field(page)).toBeFocused();
  await expect(picture(page, 'Eine Zeile')).toHaveText('6');
  await expectOnKeyboard(page, covered);
  await expect(toasts(page)).toHaveCount(0, { timeout: 20_000 });
  // A photo opened while typing: the keyboard goes and does not come back by itself.
  await touch(page, picture(page, 'Eine Zeile'));
  await expect(field(page)).toBeFocused();
  await touch(page, thumb(page, 'Eine Zeile', 1));
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectNoKeyboard(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(field(page)).not.toBeFocused();
  // Neither with a menu.
  await touch(page, field(page));
  await expectOnKeyboard(page, covered);
  await touch(page, page.getByRole('button', { name: 'Aktionen für die Liste' }));
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(field(page)).not.toBeFocused();
  await expectNoKeyboard(page);
  await expectHeadStill(page);
});

test.describe('without a service worker, whose requests go past `page.route` in WebKit', () => {
  test.use({ serviceWorkers: 'block' });
  test('photos without a network, uploaded later, on a second device', async ({ page, context, browser }) => {
    const email = await register(page);
    await newList(page, ['Brot']);
    const files = await pictures(page, 2);
    // Playwright's offline WebKit reads no blob either, not even one in memory (an iPhone does): there only the server is
    // out of reach.
    const chromium = test.info().project.name.startsWith('chromium');
    if (chromium) await context.setOffline(true);
    else await page.route('**/api/**', (route) => route.abort());
    await pick(page, files);
    await field(page).fill('Käse');
    await send(page);
    await expect(picture(page, 'Käse')).toHaveText('2');
    await picture(page, 'Käse').tap();
    // Drawn from the device.
    const drawn = (p: Page) =>
      expect
        .poll(() =>
          row(p, 'Käse')
            .locator('img')
            .evaluateAll((all) => all.map((i) => (i as HTMLImageElement).naturalWidth > 0)),
        )
        .toEqual([true, true, true]);
    await drawn(page);
    const uploads: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'PUT' && r.url().includes('/api/photos/')) uploads.push(r.url());
    });
    if (chromium) await context.setOffline(false);
    else await page.unroute('**/api/**');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const { changes } = (await (await fetch('/api/sync/pull?since=0')).json()) as {
              changes: { table: string; data: { photoId: string } }[];
            };
            const ids = changes.filter((c) => c.table === 'shoppingPhotos').map((c) => c.data.photoId);
            return Promise.all(ids.map(async (id) => (await fetch(`/api/photos/${id}`)).status));
          }),
        { timeout: 30_000 },
      )
      .toEqual([200, 200]);
    expect(uploads.length).toBeGreaterThanOrEqual(2);

    const second = await secondDevice(browser, email);
    await second.goto('/shopping');
    await second.getByRole('link', { name: /2.offen/ }).tap();
    await expect(picture(second, 'Käse')).toHaveText('2');
    await picture(second, 'Käse').tap();
    await drawn(second);
    await second.context().close();
  });
});

test('the food search puts names on the list', async ({ page }) => {
  await register(page);
  await newList(page, []);
  const search = async () => {
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
    await page.getByRole('menuitem', { name: 'Suchen' }).tap();
    await expect(page.getByRole('heading', { name: 'Eintrag hinzufügen' })).toBeVisible();
  };
  // A new list is still there after a look into the search.
  await search();
  await shot(page, 'search-empty');
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
  await field(page).fill('Kaff');
  await search();
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  const hit = page.getByRole('button', { name: /^Hafer Flocken/ }).first();
  await hit.tap();
  await expect(page.getByRole('button', { name: /^Hafer Flocken.*, auf der Liste$/ })).toBeVisible();
  await page.getByLabel('Lebensmittel suchen').fill('banane');
  const banana = page.getByRole('button', { name: /^Banane/ }).first();
  await banana.tap();
  await expect(page.getByRole('button', { name: /^Banane.*, auf der Liste$/ })).toBeVisible();
  await shot(page, 'search');
  expect(await smallTargets(page)).toEqual([]);
  await page.getByRole('button', { name: /^Banane.*, auf der Liste$/ }).tap();
  await expect(page.getByRole('button', { name: /, auf der Liste$/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(entry(page, 'Hafer Flocken')).toBeVisible();
  await expect(page.locator('[data-entry]')).toHaveCount(1);
  await expect(field(page)).toHaveValue('Kaff');
  await page.goto('/');
  await expect(page.getByText(/Hafer Flocken/)).toHaveCount(0);
});

test.describe('with a faked AI', () => {
  // In WebKit a request of a page the service worker controls goes past `page.route`.
  test.use({ serviceWorkers: 'block' });

  test('sorting: a change meanwhile stays, undo, errors, offline', async ({ page, context }) => {
    await register(page);
    await page.route('**/api/ai/status', (r) => r.fulfill({ json: { enabled: true, model: 'fake' } }));
    let release = () => {};
    let fail: { status: number; json: unknown } | null = null;
    let calls = 0;
    await page.route('**/api/ai/shopping-sort', async (r) => {
      calls++;
      if (fail) return r.fulfill(fail);
      const { items } = r.request().postDataJSON() as { items: { id: string; text: string }[] };
      await new Promise<void>((ok) => (release = ok));
      const ids = (texts: string[]) => items.filter((i) => texts.includes(i.text)).map((i) => i.id);
      await r.fulfill({
        json: {
          groups: [
            { existing: null, newName: 'Obst', items: ids(['Äpfel', 'Birnen']) },
            { existing: null, newName: 'Kühlregal', items: ids(['Milch', 'Quark']) },
          ],
          model: 'fake',
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
        },
      });
    });
    await newList(page, ['Milch', 'Äpfel', 'Quark', 'Birnen']);
    const AI = 'Mit KI gruppieren und sortieren';
    await expect(toasts(page)).toHaveCount(0, { timeout: 20_000 });
    await page.getByRole('button', { name: 'Aktionen für die Liste' }).tap();
    await shot(page, 'ai-menu');
    await page.getByRole('menuitem', { name: AI }).tap();
    await expect.poll(() => calls).toBe(1);
    await expect(page.getByRole('button', { name: 'Aktionen für die Liste' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    await shot(page, 'ai-working');
    await entry(page, 'Quark').tap();
    await field(page).fill('Magerquark');
    await send(page);
    await expect(entry(page, 'Magerquark')).toBeVisible();
    release();
    await expect(toast(page, '3 Einträge sortiert')).toBeVisible();
    await expectOrder(page, ['Magerquark', '[Obst]', 'Äpfel', 'Birnen', '[Kühlregal]', 'Milch']);
    await shot(page, 'ai-sorted');
    await toasts(page).filter({ hasText: 'sortiert' }).getByRole('button', { name: 'Rückgängig' }).tap();
    await expectOrder(page, ['Milch', 'Äpfel', 'Magerquark', 'Birnen']);

    fail = { status: 504, json: { error: 'ai_timeout' } };
    await choose(page, 'Aktionen für die Liste', AI);
    await expect(toast(page, 'Das Sortieren hat zu lange gedauert und wurde abgebrochen')).toBeVisible();
    await shot(page, 'ai-error');
    await expectOrder(page, ['Milch', 'Äpfel', 'Magerquark', 'Birnen']);
    expect(calls).toBe(2);

    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.getByRole('button', { name: 'Aktionen für die Liste' }).tap();
    await expect(page.getByRole('menuitem', { name: /KI.*Offline/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await shot(page, 'ai-offline');
  });
});

test('an access for a program: shown once, works, revoked alone', async ({ page, playwright }) => {
  await register(page);
  await newList(page, ['Brot']);
  await page.goto('/shopping');
  await choose(page, 'Aktionen für Einkaufslisten', 'Zugänge');
  await expect(page.getByText('Noch keine Zugänge')).toBeVisible();
  await shot(page, 'access-empty');
  const create = async (name: string) => {
    await page.getByRole('button', { name: 'Neuer Zugang' }).tap();
    await page.getByRole('dialog').getByRole('textbox').fill(name);
    await page.getByRole('dialog').getByRole('button', { name: 'Zugang erstellen' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    return page.locator('code', { hasText: 'ftsl_' }).innerText();
  };
  const first = await create('Home Assistant');
  const other = await create('Skript');
  await shot(page, 'access-made');
  expect(await smallTargets(page)).toEqual([]);
  const origin = new URL(page.url()).origin;
  const request = await playwright.request.newContext({ baseURL: origin });
  const statusOf = async (token: string) =>
    (await request.get('/api/shopping/lists', { headers: { Authorization: `Bearer ${token}` } })).status();
  expect([await statusOf(first), await statusOf(other)]).toEqual([200, 200]);
  await page.reload();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await expect(page.getByText('ftsl_')).toHaveCount(0);
  await page.getByRole('button', { name: '„Home Assistant“ widerrufen' }).tap();
  await shot(page, 'access-revoke');
  await page.getByRole('dialog').getByRole('button', { name: 'Widerrufen' }).tap();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  expect([await statusOf(first), await statusOf(other)]).toEqual([401, 200]);
  await request.dispose();
});

test('a list that ends just above the field shows one line there', async ({ page }) => {
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier', 'Reis']);
  await group(page, 'Kühlregal', ['Milch']);
  const { width } = page.viewportSize()!;
  // The height at which list and field just fit, then a few pixels more and less.
  const fits = await page.evaluate(() => {
    const box = (q: string) => document.querySelector(q)!.getBoundingClientRect();
    const rows = [...document.querySelectorAll('[data-entry]')].map((r) => r.getBoundingClientRect().bottom);
    return Math.ceil(
      Math.max(...rows) +
        document.querySelector('[data-page-shell]')!.scrollTop +
        box('[data-page-footer]').height,
    );
  });
  for (const more of [-30, -2, 0, 3, 7, 11, 40]) {
    await page.setViewportSize({ width, height: fits + more });
    await page.waitForTimeout(150);
    expect(await doubleLines(page), `${more} px more`).toEqual([]);
    if (more === 7) await shot(page, 'just-fits');
  }
});

test('a long entry stays inside the dialog "Verschieben", the big photo cannot be scrolled away', async ({
  page,
}) => {
  await register(page);
  await newList(page, [
    'Hähnchenbrust, die große Packung, wenn sie im Angebot ist, sonst zwei kleine',
    'Brot',
  ]);
  await pick(page, await pictures(page, 2));
  await field(page).fill('Käse');
  await send(page);
  await picture(page, 'Käse').tap();
  await thumb(page, 'Käse', 1).tap();
  const viewer = page.locator('[data-slot="photo-stack"]');
  await expect(viewer).toBeVisible();
  expect(await viewer.evaluate((el) => ((el.scrollLeft = 200), el.scrollLeft))).toBe(0);
  await page.keyboard.press('Escape');

  await choose(page, 'Aktionen für die Liste', 'Fotos auswählen');
  await row(page, 'Käse').getByRole('button', { name: 'Foto 1 auswählen' }).tap();
  await page.getByRole('button', { name: 'Verschieben' }).tap();
  const body = page.locator('[data-slot="dialog-body"]');
  await expect(body).toBeVisible();
  expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});
