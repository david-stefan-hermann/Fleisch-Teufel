import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntryComposer, type EntryComposerHandle, type EntryComposerProps } from '@/components/EntryComposer';
import { IconLibrary } from '@/components/icons';
import { watchKeyboard } from '@/lib/keyboard';
import { openMenu } from './headMenu';

vi.mock('@/app/session', () => ({ useDb: () => ({}) }));

afterEach(cleanup);

/** The composer with a text of its own; `focus` hands the focus to it from outside. */
function Host({
  start = '',
  ...props
}: { start?: string } & Partial<Omit<EntryComposerProps, 'value' | 'onChange'>>) {
  const [value, setValue] = useState(start);
  const ref = useRef<EntryComposerHandle>(null);
  return (
    <>
      <button type="button" onClick={() => ref.current?.focus()}>
        fokussieren
      </button>
      <button type="button" onClick={() => ref.current?.sent()}>
        gesendet
      </button>
      <EntryComposer
        ref={ref}
        label="Neuer Eintrag"
        placeholder="Neuer Eintrag"
        onSubmit={() => {}}
        submitLabel="Eintrag anlegen"
        canSubmit={value.trim() !== ''}
        {...props}
        value={value}
        onChange={setValue}
      />
    </>
  );
}

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Neuer Eintrag' });

describe('EntryComposer', () => {
  it('only the arrow sends, the text stays the owner’s business; Enter breaks the line', () => {
    const onSubmit = vi.fn();
    render(<Host start="Milch" onSubmit={onSubmit} />);
    expect(fireEvent.keyDown(field(), { key: 'Enter' })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(field().getAttribute('enterkeyhint')).toBe('enter');
    fireEvent.click(screen.getByRole('button', { name: 'Eintrag anlegen' }));
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(field().value).toBe('Milch');
  });

  it('a name has one line: the return key saves like the arrow, once, and not while a word is composed', () => {
    const onSubmit = vi.fn();
    const { rerender } = render(<Host start="Obst" singleLine onSubmit={onSubmit} />);
    expect(field().getAttribute('enterkeyhint')).toBe('done');
    expect(fireEvent.keyDown(field(), { key: 'Enter', isComposing: true })).toBe(false);
    expect(fireEvent.keyDown(field(), { key: 'Enter', repeat: true })).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(field(), { key: 'Enter' })).toBe(false);
    expect(onSubmit).toHaveBeenCalledOnce();
    // Nothing to send: as little as the disabled arrow.
    rerender(<Host start="Obst" singleLine onSubmit={onSubmit} canSubmit={false} />);
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('nothing to send: the arrow keeps its place, disabled', () => {
    render(<Host />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Eintrag anlegen' }).disabled).toBe(true);
  });

  it('the tap that opens the keyboard is answered here, without scrolling; every later one is the system’s', () => {
    render(<Host start="Milch" />);
    const focus = vi.spyOn(field(), 'focus');
    const tap = (dy = 0) => {
      fireEvent.touchStart(field(), { touches: [{ clientX: 50, clientY: 50 }] });
      return fireEvent.touchEnd(field(), { changedTouches: [{ clientX: 50, clientY: 50 + dy }] });
    };
    // A scroll that began on the field.
    expect(tap(30)).toBe(true);
    expect(focus).not.toHaveBeenCalled();
    expect(tap()).toBe(false);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(field());
    expect(tap()).toBe(true);
  });

  it('a finger that rests on the field opens the keyboard as well', () => {
    render(<Host />);
    const at = { clientX: 50, clientY: 50 };
    vi.useFakeTimers({ now: 0 });
    fireEvent.touchStart(field(), { touches: [at] });
    vi.advanceTimersByTime(900);
    expect(fireEvent.touchEnd(field(), { changedTouches: [at] })).toBe(false);
    vi.useRealTimers();
    expect(document.activeElement).toBe(field());
  });

  it('a focus by iOS itself is taken once more without scrolling, before and after WebKit tells about it', async () => {
    render(<Host start="Milch" />);
    field().focus();
    const focus = vi.spyOn(field(), 'focus');
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(0);
    // The app comes back to the front: a `focus` without a `focusin`.
    fireEvent(field(), new FocusEvent('focus'));
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
    // Right after the event too, however late the first frame is drawn; then once more in it.
    frame.mockRestore();
    await vi.waitFor(() => expect(focus).toHaveBeenCalledTimes(2));
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    fireEvent(field(), new FocusEvent('focus'));
    await vi.waitFor(() => expect(focus).toHaveBeenCalledTimes(5));
  });

  it('while something is changed the plus is an X and the arrow saves', () => {
    const onCancel = vi.fn();
    const menu = [{ label: 'Fotos', icon: IconLibrary, onSelect: () => {} }];
    const { rerender } = render(<Host start="Eiklar" menu={menu} />);
    expect(screen.getByRole('button', { name: 'Hinzufügen' })).toBeTruthy();
    const same = field();
    rerender(<Host start="Eiklar" menu={menu} onCancel={onCancel} submitLabel="Speichern" />);
    expect(screen.queryByRole('button', { name: 'Hinzufügen' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    expect(onCancel).toHaveBeenCalledOnce();
    // The same element in both states, or the keyboard would close.
    expect(field()).toBe(same);
  });

  it('a press on arrow or X keeps the focus in the field, without taking the click away', () => {
    render(<Host start="Milch" onCancel={() => {}} submitLabel="Speichern" />);
    for (const name of ['Speichern', 'Bearbeiten abbrechen']) {
      const button = screen.getByRole('button', { name });
      const mouse = createEvent.mouseDown(button);
      fireEvent(button, mouse);
      expect(mouse.defaultPrevented, name).toBe(true);
      // A prevented `pointerdown` sends no click in WebKit.
      const pointer = createEvent.pointerDown(button);
      fireEvent(button, pointer);
      expect(pointer.defaultPrevented, name).toBe(false);
    }
  });

  it('a second tap on the arrow, disabled after sending, leaves the focus in the field too', () => {
    render(<Host />);
    // The disabled arrow lets the press through to the line it stands in.
    const line = screen.getByRole('button', { name: 'Eintrag anlegen' }).parentElement!;
    expect(fireEvent.mouseDown(line)).toBe(false);
    // In the field the system sets the cursor.
    expect(fireEvent.mouseDown(field())).toBe(true);
  });

  it('after a send no tap gets through at the place of the arrow, until the field is tapped again', () => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 });
    vi.stubGlobal('visualViewport', vv);
    const unwatch = watchKeyboard();
    const onSubmit = vi.fn();
    render(<Host start="Milch" onSubmit={onSubmit} />);
    const arrow = screen.getByRole('button', { name: 'Eintrag anlegen' });
    const at = { clientX: 354, clientY: 302 };
    const tapArrow = () => {
      const lift = createEvent.pointerUp(arrow);
      Object.defineProperties(lift, { clientX: { value: at.clientX }, clientY: { value: at.clientY } });
      fireEvent(arrow, lift);
      fireEvent.click(arrow, at);
    };
    const openKeyboard = () => {
      act(() => field().focus());
      act(() => {
        vv.height = window.innerHeight - 300;
        vv.dispatchEvent(new Event('resize'));
      });
    };
    openKeyboard();
    tapArrow();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'gesendet' }));
    expect(document.activeElement).not.toBe(field());
    // The second tap of a double tap.
    tapArrow();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    // The next entry, typed and sent at once: the arrow stands there again.
    openKeyboard();
    tapArrow();
    expect(onSubmit).toHaveBeenCalledTimes(2);
    unwatch();
    vi.unstubAllGlobals();
  });

  it('focus() puts the cursor behind the text', () => {
    render(<Host start="Eiklar" />);
    fireEvent.click(screen.getByRole('button', { name: 'fokussieren' }));
    expect(document.activeElement).toBe(field());
    expect(field().selectionStart).toBe('Eiklar'.length);
  });

  it('the plus menu and the waiting photos', async () => {
    const onSelect = vi.fn();
    const onRemovePhoto = vi.fn();
    render(
      <Host
        menu={[{ label: 'Fotos', icon: IconLibrary, onSelect }]}
        photos={[{ key: 'a', blob: null }]}
        onRemovePhoto={onRemovePhoto}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 entfernen' }));
    expect(onRemovePhoto).toHaveBeenCalledWith('a');
    await openMenu(document.body, 'Hinzufügen');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Fotos' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
