import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FullscreenOverlay } from '@/components/FullscreenOverlay';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { focusOrigin, returnFocus } from '@/components/ui/focusReturn';

/**
 * Focus return after dialogs, menus and the full-screen layer (bausteine-pruefung H1, M2). Safari gives a
 * tapped button no focus; jsdom does not focus on a click either, so a press here is what a tap is there.
 */

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

/** A tap as Safari delivers it: pointer events and a click, the focus stays where it was. */
function tap(el: Element) {
  fireEvent.pointerDown(el);
  fireEvent.pointerUp(el);
  fireEvent.click(el);
}

describe('focusOrigin', () => {
  it('takes the pressed button when the focus is on body', () => {
    document.body.innerHTML = '<button id="b">Uhrzeit ändern</button>';
    const button = document.getElementById('b')!;
    fireEvent.pointerDown(button);
    expect(document.activeElement).toBe(document.body);
    expect(focusOrigin()).toBe(button);
  });

  it('takes the element inside a pressed button (an icon) as that button', () => {
    document.body.innerHTML = '<button id="b"><svg id="icon"></svg></button>';
    fireEvent.pointerDown(document.getElementById('icon')!);
    expect(focusOrigin()).toBe(document.getElementById('b'));
  });

  it('forgets the press on a key: the focus tells then', () => {
    document.body.innerHTML = '<button id="b">x</button>';
    fireEvent.pointerDown(document.getElementById('b')!);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(focusOrigin()).toBeNull();
  });

  it('maps a pressed menu item to the button of its menu, also once the item is gone', () => {
    document.body.innerHTML =
      '<button id="t">⋯</button><div role="menu" aria-labelledby="t"><div role="menuitem" tabindex="-1" id="i">Kopieren</div></div>';
    fireEvent.pointerDown(document.getElementById('i')!);
    document.querySelector('[role=menu]')!.remove();
    expect(focusOrigin()).toBe(document.getElementById('t'));
  });

  it('prefers the element that has the focus', () => {
    document.body.innerHTML = '<button id="a">a</button><input id="f" />';
    fireEvent.pointerDown(document.getElementById('a')!);
    const field = document.getElementById('f')!;
    field.focus();
    expect(focusOrigin()).toBe(field);
  });

  it('skips a field of the opening layer that took the focus on mount: what it took it from', () => {
    // `NameDialog`: its name field (`autoFocus`) has the focus before the layer asks for the origin.
    document.body.innerHTML = '<button id="b">Eigener Name</button><div id="layer"><input id="f" /></div>';
    const button = document.getElementById('b')!;
    button.focus();
    document.getElementById('f')!.focus();
    expect(focusOrigin(document.getElementById('layer'))).toBe(button);
  });
});

describe('returnFocus', () => {
  it('tries again on the next frame when the element is still inert', async () => {
    document.body.innerHTML = '<div id="page" inert><button id="b">x</button></div>';
    const button = document.getElementById('b')!;
    returnFocus(button);
    expect(document.activeElement).toBe(document.body);
    document.getElementById('page')!.removeAttribute('inert');
    await vi.waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('leaves the focus alone when something else took it meanwhile', async () => {
    document.body.innerHTML = '<div id="page" inert><button id="b">x</button></div><input id="f" />';
    returnFocus(document.getElementById('b'));
    document.getElementById('f')!.focus();
    document.getElementById('page')!.removeAttribute('inert');
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(document.activeElement).toBe(document.getElementById('f'));
  });
});

function DialogByState() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Uhrzeit ändern
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Uhrzeit</DialogTitle>
          <DialogDescription>Frühstück</DialogDescription>
          <button type="button" onClick={() => setOpen(false)}>
            Abbrechen
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}

describe('Dialog opened by a tap (H1)', () => {
  it('gives the focus back to the tapped button after Escape', async () => {
    render(<DialogByState />);
    const trigger = screen.getByRole('button', { name: 'Uhrzeit ändern' });
    tap(trigger);
    await screen.findByRole('dialog');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('gives the focus back to the tapped button after "Abbrechen"', async () => {
    render(<DialogByState />);
    const trigger = screen.getByRole('button', { name: 'Uhrzeit ändern' });
    tap(trigger);
    tap(await screen.findByRole('button', { name: 'Abbrechen' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});

function OverlayPage({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <main>
        <h1>Lebensmittel</h1>
        <button type="button" onClick={() => setOpen(true)}>
          Barcode scannen
        </button>
      </main>
      <section aria-live="polite" tabIndex={-1} aria-label="Mitteilungen">
        <button type="button">Rückgängig</button>
      </section>
      {open && (
        <FullscreenOverlay
          title="Barcode scannen"
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
        >
          <p>Kamera</p>
        </FullscreenOverlay>
      )}
    </>
  );
}

describe('FullscreenOverlay (M2)', () => {
  it('makes the page below inert, keeps the toaster usable and lifts it on closing', () => {
    const { container } = render(<OverlayPage />);
    tap(screen.getByRole('button', { name: 'Barcode scannen' }));
    expect(container.hasAttribute('inert')).toBe(false);
    const main = container.querySelector('main')!;
    expect(main.closest('[inert]')).not.toBeNull();
    expect(container.querySelector('section[aria-live]')!.closest('[inert]')).toBeNull();
    expect(screen.getByRole('dialog').closest('[inert]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
  });

  it('has no second main landmark', () => {
    render(<OverlayPage />);
    tap(screen.getByRole('button', { name: 'Barcode scannen' }));
    expect(screen.getByRole('dialog').querySelector('main')).toBeNull();
    expect(document.querySelectorAll('main')).toHaveLength(1);
  });

  it('starts on the X and gives the focus back to the tapped button', async () => {
    render(<OverlayPage />);
    const trigger = screen.getByRole('button', { name: 'Barcode scannen' });
    tap(trigger);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Schließen' }));
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('leaves an Escape that a layer inside already handled alone', () => {
    const onClose = vi.fn();
    render(<OverlayPage onClose={onClose} />);
    tap(screen.getByRole('button', { name: 'Barcode scannen' }));
    const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    handled.preventDefault();
    act(() => {
      document.dispatchEvent(handled);
    });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
