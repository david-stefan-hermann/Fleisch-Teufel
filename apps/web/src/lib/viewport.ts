/**
 * The two viewports of a phone. `position: fixed` and `sticky` stand in the layout viewport; the on-screen
 * keyboard of iOS leaves it as it is and only shrinks and shifts the visual viewport over it. All values are
 * in the coordinates of `getBoundingClientRect` (0 is the top of the layout viewport).
 */

let ruler: HTMLElement | null = null;

/**
 * The height of the layout viewport, measured on an invisible fixed element: neither `innerHeight` nor
 * `clientHeight` promises to be the box fixed and sticky elements stand in while Safari's bars or the keyboard
 * show. Without layout (tests): `innerHeight`.
 */
export function layoutHeight(): number {
  if (!ruler?.isConnected) {
    ruler = document.createElement('div');
    ruler.setAttribute('aria-hidden', 'true');
    ruler.style.cssText = 'position:fixed;inset:0 auto 0 0;width:0;visibility:hidden;pointer-events:none';
    document.body.append(ruler);
  }
  return ruler.getBoundingClientRect().height || window.innerHeight;
}

/** Top and bottom of what the person sees of the layout viewport (all of it without a keyboard). */
export function visibleArea(): { top: number; bottom: number } {
  const layout = layoutHeight();
  const vv = window.visualViewport;
  if (!vv) return { top: 0, bottom: layout };
  const top = Math.max(0, vv.offsetTop);
  return { top, bottom: Math.min(layout, top + vv.height) };
}
