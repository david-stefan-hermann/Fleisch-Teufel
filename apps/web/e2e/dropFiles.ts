import type { Page } from '@playwright/test';

/** Artificial pictures: a plain area with a number. */
export async function pictures(page: Page, count: number) {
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

/** Files dragged in from outside: a real `DataTransfer` with `File` objects, fired on the page. */
export async function dragFiles(page: Page, count: number, extra: string[] = []) {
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
