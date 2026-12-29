import { expect, test, type Locator, type Page } from '@playwright/test';
import { openGallery } from './gallery';

/**
 * Nothing is marked by marking gestures on a button, a row or plain text; fields and values to copy are. The long
 * press menu of iOS cannot be seen in any engine here (`test/no-select.test.ts` reads its rule).
 */

const marked = (page: Page) => page.evaluate(() => String(getSelection()));

const piece = (page: Page, name: string) =>
  page.locator('div.border-t', { has: page.getByText(name, { exact: true }) }).last();

/** Double tap, triple tap and a drag across, as a mouse does them: what marks text in an engine. */
async function tryToMark(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await page.evaluate(() => getSelection()!.removeAllRanges());
  await target.dblclick();
  expect(await marked(page)).toBe('');
  await target.click({ clickCount: 3 });
  expect(await marked(page)).toBe('');
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await marked(page)).toBe('');
}

test('a button, a row and plain text are not marked; a field and a value to copy are', async ({ page }) => {
  await openGallery(page);

  const copy = piece(page, 'CopyField');
  await tryToMark(page, copy.getByRole('button', { name: 'Adresse kopieren' }));
  await tryToMark(page, copy.getByText('Adresse', { exact: true }));
  await tryToMark(page, piece(page, 'ItemList, ItemRow').getByRole('listitem').first());

  const value = copy.locator('code.select-all');
  await value.click();
  expect(await marked(page)).toBe('https://fleisch-teufel.example/api/steps/import');

  for (const field of [
    piece(page, 'TextAreaField').locator('textarea').first(),
    page.locator('input[type="email"]').first(),
  ]) {
    await field.scrollIntoViewIfNeeded();
    await field.fill('markierbar');
    await field.dblclick({ position: { x: 24, y: 16 } });
    expect(
      await field.evaluate((el: HTMLInputElement | HTMLTextAreaElement) =>
        // An email field has no selection offsets: ask for the style there.
        el.selectionStart === null
          ? getComputedStyle(el).getPropertyValue('-webkit-user-select') || getComputedStyle(el).userSelect
          : el.value.slice(el.selectionStart, el.selectionEnd!),
      ),
    ).toMatch(/^(markierbar|text)$/);
  }
});
