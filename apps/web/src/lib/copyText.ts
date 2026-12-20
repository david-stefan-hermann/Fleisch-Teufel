/**
 * Puts `text` into the system clipboard. The Clipboard API exists only in a secure context (https,
 * localhost); over plain http on the LAN (and in older WebViews) it is missing or refuses, so a hidden
 * textarea is selected and `document.execCommand('copy')` copies it. Call it straight from the tap: the
 * fallback needs the user gesture. Resolves `true` only when one of the two ways reported success.
 */
export async function copyText(text: string): Promise<boolean> {
  const api = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (api?.writeText && (typeof window === 'undefined' || window.isSecureContext !== false)) {
    try {
      await api.writeText(text);
      return true;
    } catch {
      // Refused (permission, focus): the selection way below may still work.
    }
  }
  return copyBySelection(text);
}

/** The old way: select a hidden textarea with the text and run the copy command. */
export function copyBySelection(text: string): boolean {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const area = document.createElement('textarea');
  area.value = text;
  // iOS selects only an editable field that is in the layout; 16 px keeps it from zooming in.
  area.setAttribute('aria-hidden', 'true');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '0';
  area.style.opacity = '0';
  area.style.fontSize = '16px';
  area.style.pointerEvents = 'none';
  document.body.append(area);
  try {
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
    active?.focus({ preventScroll: true });
  }
}
