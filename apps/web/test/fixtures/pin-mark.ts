/**
 * The pin mark of a row, as `RowTitle` draws it: the visible pin (`PinMark`, hidden from screen readers)
 * fixed before the name, and ", angepinnt" spoken after the name.
 */
export function pinMark(scope: ParentNode = document): Element | null {
  return scope.querySelector('[data-pin-mark]');
}

/** `pinMark`, failing when there is none (a `getBy` query). */
export function getPinMark(scope: ParentNode = document): Element {
  const mark = pinMark(scope);
  if (!mark) throw new Error('no pin mark');
  return mark;
}

/**
 * The mark stands before the name in the same row title, and screen readers hear the name first, then
 * ", angepinnt" (the name element `titleEl` is the text node's element, as `getByText` finds it).
 */
export function markBeforeTitle(mark: Element | null, titleEl: Element): boolean {
  if (!mark) return false;
  const title = titleEl.closest('[data-row-title]');
  if (!title || mark.closest('[data-row-title]') !== title) return false;
  if (!(mark.compareDocumentPosition(titleEl) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
  if (mark.getAttribute('aria-hidden') !== 'true') return false;
  const spoken = [...title.querySelectorAll('.sr-only')].find((s) => s.textContent === ', angepinnt');
  return !!spoken && !!(titleEl.compareDocumentPosition(spoken) & Node.DOCUMENT_POSITION_FOLLOWING);
}

/** The name a row shows (its `RowTitle`'s text, without the spoken ", angepinnt"). */
export function rowName(scope: ParentNode): string | null | undefined {
  return scope.querySelector('[data-row-title] .marquee-track > span')?.textContent;
}
