/** How long a page may take to stand again, and how long its rows may follow it. */
const LONGEST_MS = 1500;
const ROWS_MS = 300;

/**
 * Until the content of `box` that is about to be built anew stands again, its picture stays over it (`over`, else empty) and
 * the box keeps its height: nothing flickers and nothing below moves. `content` finds what counts as the content.
 */
export function holdStill(box: HTMLElement | null, over: HTMLElement | null, content: string): void {
  const old = box?.querySelector<HTMLElement>(content);
  if (!box || !over || !old) return;
  const height = box.offsetHeight;
  box.style.minHeight = `${height}px`;
  const copy = old.cloneNode(true) as HTMLElement;
  // A picture only: no label or test finds its fields.
  for (const el of [copy, ...copy.querySelectorAll('*')])
    for (const name of ['id', 'for', 'aria-label', 'aria-labelledby']) el.removeAttribute(name);
  over.replaceChildren(copy);
  const start = performance.now();
  let since = 0;
  const wait = () => {
    const at = performance.now();
    const now = box.querySelector<HTMLElement>(content);
    if (now && now !== old && now.childElementCount > 0) since ||= at;
    const stands = since > 0 && (now!.offsetHeight >= height || at - since > ROWS_MS);
    // Another picture took its place: it is the one that waits now.
    if (!over.contains(copy)) return;
    if (!stands && at - start < LONGEST_MS) return void requestAnimationFrame(wait);
    over.replaceChildren();
    box.style.minHeight = '';
  };
  requestAnimationFrame(wait);
}
