import type React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TimeField } from '@/components/DateField';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { placeToasts, TOAST_GAP, TOASTER_PROPS, toastBottomPx } from '@/lib/notify';

const CENTRED =
  ':not(:has(textarea,input:not([type=checkbox],[type=radio],[type=file],[type=date],[type=time],[type=hidden])))';

function dialogWith(content: React.ReactNode) {
  render(
    <Dialog open>
      <DialogContent>
        <DialogTitle>Frühstück um 01:30</DialogTitle>
        <DialogDescription>Tag</DialogDescription>
        {content}
      </DialogContent>
    </Dialog>,
  );
  return screen.getByRole('dialog');
}

describe('dialog position', () => {
  it('centres a dialog without a typing field (the night question) in the visual viewport', () => {
    const dialog = dialogWith(<TimeField label="Uhrzeit" value="01:30" onChange={() => {}} />);
    const cls = dialog.className;
    expect(cls).toContain(
      `[&${CENTRED}]:top-[calc(var(--vvt,0px)+var(--safe-top)+(var(--vvh,100dvh)-var(--safe-top))/2)]`,
    );
    expect(cls).toContain(`[&${CENTRED}]:-translate-y-1/2`);
    expect(dialog.matches(CENTRED)).toBe(true);
    // Never more than the visible area minus 12 px at both ends.
    expect(cls).toContain('max-h-[calc(var(--vvh,100dvh)-var(--safe-top)-24px)]');
  });

  it('keeps a dialog with a typing field at the top (the iOS keyboard)', () => {
    const dialog = dialogWith(<input inputMode="decimal" aria-label="Gewicht" />);
    expect(dialog.className).toContain('top-[calc(var(--vvt,0px)+var(--safe-top)+12px)]');
    expect(dialog.matches(CENTRED)).toBe(false);
  });
});

describe('toast floor', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.style.removeProperty('--toast-bottom');
  });

  it('sits above the tab bar when it shows', () => {
    // 800 px screen, tab bar 60 px plus 34 px home indicator.
    expect(toastBottomPx(800, 34, [{ top: 706, height: 94 }])).toBe(94 + TOAST_GAP);
  });

  it('sits above a page footer', () => {
    expect(toastBottomPx(800, 34, [{ top: 680, height: 120 }])).toBe(120 + TOAST_GAP);
  });

  it('sits above the home indicator only on a page without a bar', () => {
    expect(toastBottomPx(800, 34, [])).toBe(34 + TOAST_GAP);
  });

  it('ignores bars that are hidden or stand in the upper half (a footer scrolled away)', () => {
    expect(
      toastBottomPx(800, 34, [
        { top: 0, height: 0 },
        { top: 200, height: 90 },
      ]),
    ).toBe(34 + TOAST_GAP);
  });

  it('the Toaster reads the measured offset', () => {
    expect(TOASTER_PROPS.offset.bottom).toContain('var(--toast-bottom');
    expect(TOASTER_PROPS.mobileOffset.bottom).toContain('var(--toast-bottom');
  });

  it('placeToasts measures the bars of the page', () => {
    const nav = document.createElement('nav');
    nav.setAttribute('aria-label', 'Hauptnavigation');
    nav.getBoundingClientRect = () => ({ top: window.innerHeight - 60, height: 60 }) as DOMRect;
    document.body.append(nav);
    placeToasts();
    expect(document.documentElement.style.getPropertyValue('--toast-bottom')).toBe(`${60 + TOAST_GAP}px`);

    nav.remove();
    const footer = document.createElement('div');
    footer.setAttribute('data-page-footer', '');
    footer.getBoundingClientRect = () => ({ top: window.innerHeight - 100, height: 100 }) as DOMRect;
    document.body.append(footer);
    placeToasts();
    expect(document.documentElement.style.getPropertyValue('--toast-bottom')).toBe(`${100 + TOAST_GAP}px`);

    footer.remove();
    placeToasts();
    expect(document.documentElement.style.getPropertyValue('--toast-bottom')).toBe(`${TOAST_GAP}px`);
  });
});
