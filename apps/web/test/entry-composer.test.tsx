import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntryComposer, type EntryComposerHandle, type EntryComposerProps } from '@/components/EntryComposer';
import { IconLibrary } from '@/components/icons';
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
      <EntryComposer
        ref={ref}
        label="Neuer Eintrag"
        placeholder="Neuer Eintrag"
        onSubmit={() => {}}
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
  it('Enter and the arrow send, the text stays the owner’s business', () => {
    const onSubmit = vi.fn();
    render(<Host start="Milch" onSubmit={onSubmit} />);
    expect(fireEvent.keyDown(field(), { key: 'Enter' })).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Eintrag anlegen' }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(field().value).toBe('Milch');
  });

  it('Shift and Enter break the line, Enter of an input method only confirms its word', () => {
    const onSubmit = vi.fn();
    render(<Host start="Milch" onSubmit={onSubmit} />);
    expect(fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(field(), { key: 'Enter', keyCode: 229 })).toBe(true);
    expect(fireEvent.keyDown(field(), { key: 'Enter', isComposing: true })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('nothing to send: Enter does nothing and breaks no line', () => {
    const onSubmit = vi.fn();
    render(<Host onSubmit={onSubmit} />);
    expect(fireEvent.keyDown(field(), { key: 'Enter' })).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('while something is changed the plus is an X and the arrow saves', () => {
    const onCancel = vi.fn();
    const menu = [{ label: 'Fotos', icon: IconLibrary, onSelect: () => {} }];
    const { rerender } = render(<Host start="Eiklar" menu={menu} />);
    expect(screen.getByRole('button', { name: 'Hinzufügen' })).toBeTruthy();
    const same = field();
    rerender(<Host start="Eiklar" menu={menu} onCancel={onCancel} />);
    expect(screen.queryByRole('button', { name: 'Hinzufügen' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    expect(onCancel).toHaveBeenCalledOnce();
    // The same element in both states, or the keyboard would close.
    expect(field()).toBe(same);
  });

  it('a press on arrow or X keeps the focus in the field, without taking the click away', () => {
    render(<Host start="Milch" onCancel={() => {}} />);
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
