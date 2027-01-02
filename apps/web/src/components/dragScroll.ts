import { swallowClick } from '@/components/hold';

/** From here on it is a drag, below a click on what lies under the mouse. */
const DRAG_PX = 4;

/**
 * A sideways row under a mouse: grabbed anywhere, also on a button in it, it follows to the left and right; letting go
 * after that clicks nothing. A finger and a touchpad scroll it by themselves. While it is dragged it has `data-dragged`
 * (the closed hand in `index.css`). Returns the end.
 */
export function dragScroll(row: HTMLElement): () => void {
  let stop: (() => void) | null = null;
  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || row.scrollWidth - row.clientWidth <= 1) return;
    stop?.();
    const { clientX: x, pointerId } = e;
    const from = row.scrollLeft;
    let dragged = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      // Let go without it arriving here.
      if (ev.buttons === 0) return stop?.();
      if (!dragged && Math.abs(ev.clientX - x) < DRAG_PX) return;
      dragged = true;
      row.setAttribute('data-dragged', '');
      row.scrollLeft = from + x - ev.clientX;
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (dragged) swallowClick();
      stop?.();
    };
    stop = () => {
      stop = null;
      row.removeAttribute('data-dragged');
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  };
  // The browser would carry a picture of a tile away instead.
  const noCarry = (e: DragEvent) => e.preventDefault();
  row.addEventListener('pointerdown', down);
  row.addEventListener('dragstart', noCarry);
  return () => {
    stop?.();
    row.removeEventListener('pointerdown', down);
    row.removeEventListener('dragstart', noCarry);
  };
}
