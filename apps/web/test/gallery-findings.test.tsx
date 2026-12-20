import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CopyField } from '@/components/CopyField';
import { PhotoStrip } from '@/components/PhotoStrip';
import { DateTrigger, TimeTrigger } from '@/components/DateField';
import { InlineTarget } from '@/components/tappable';
import { copyText } from '@/lib/copyText';

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), undo: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify }));
vi.mock('@/app/session', () => ({ useDb: () => ({}) }));

const realClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

beforeEach(() => {
  notify.success.mockReset();
  notify.error.mockReset();
});

afterEach(() => {
  cleanup();
  if (realClipboard) Object.defineProperty(navigator, 'clipboard', realClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(document, 'execCommand');
});

describe('copyText', () => {
  it('uses the Clipboard API where it exists', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const exec = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true });
    expect(await copyText('abc')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('abc');
    expect(exec).not.toHaveBeenCalled();
  });

  it('falls back to selecting a hidden field and the copy command without the API (http on the LAN)', async () => {
    setClipboard(undefined);
    let copied = '';
    const exec = vi.fn((cmd: string) => {
      const el = document.activeElement as HTMLTextAreaElement;
      copied = el.value.slice(el.selectionStart, el.selectionEnd);
      return cmd === 'copy';
    });
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true });
    expect(await copyText('https://x.example/api')).toBe(true);
    expect(copied).toBe('https://x.example/api');
    // The helper field is gone again.
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('falls back when the API refuses, and reports failure when nothing copies', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('NotAllowed')) });
    Object.defineProperty(document, 'execCommand', { value: vi.fn(() => false), configurable: true });
    expect(await copyText('abc')).toBe(false);
  });
});

describe('CopyField', () => {
  it('says "kopiert" when the fallback copied', async () => {
    setClipboard(undefined);
    Object.defineProperty(document, 'execCommand', { value: vi.fn(() => true), configurable: true });
    render(<CopyField label="Adresse" value="https://x.example/api" />);
    fireEvent.click(screen.getByRole('button', { name: 'Adresse kopieren' }));
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Adresse kopiert'));
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('fails honestly and selects the value for copying by hand', async () => {
    setClipboard(undefined);
    Object.defineProperty(document, 'execCommand', { value: vi.fn(() => false), configurable: true });
    render(<CopyField label="Zugang" value="tok-123" />);
    fireEvent.click(screen.getByRole('button', { name: 'Zugang kopieren' }));
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Kopieren nicht möglich'));
    expect(notify.success).not.toHaveBeenCalled();
    expect(String(window.getSelection())).toBe('tok-123');
  });
});

describe('InlineTarget: the pressed state is its one sign', () => {
  it('carries no arrow, darkens while pressed, also as a menu trigger child', () => {
    render(<InlineTarget onClick={() => {}}>12:30</InlineTarget>);
    const button = screen.getByRole('button', { name: '12:30' });
    expect(button.querySelector('svg')).toBeNull();
    expect(button.className).toContain('active:bg-accent');
  });

  it('keeps a link (asChild) a link without an arrow added', () => {
    render(
      <InlineTarget asChild>
        <a href="/x">Frühstück</a>
      </InlineTarget>,
    );
    const link = screen.getByRole('link', { name: 'Frühstück' });
    expect(link.querySelector('svg')).toBeNull();
    expect(link.className).toContain('active:bg-accent');
  });

  it('gives the diary date and the meal time no arrow either', () => {
    const { container } = render(
      <>
        <DateTrigger label="Datum wählen" value="2026-12-19" onChange={() => {}}>
          Heute
        </DateTrigger>
        <TimeTrigger label="Zeit" value="12:30" onCommit={() => {}} />
      </>,
    );
    expect(container.querySelector('label svg')).toBeNull();
  });
});

describe('PhotoStrip', () => {
  it('keeps room at the start of the strip for the ring of the chosen first photo', () => {
    render(
      <PhotoStrip
        photos={[
          { key: 'a', blob: null },
          { key: 'b', blob: null },
        ]}
        alt="Mahlzeit"
        max={4}
      />,
    );
    const strip = screen.getByRole('list', { name: 'Fotos' });
    // ring-2 plus ring-offset-2 reach 4 px past the thumbnail: pl-1 and pb-1 are 4 px.
    expect(strip.className).toMatch(/\bpl-1\b/);
    expect(strip.className).toMatch(/\bpb-1\b/);
    expect(strip.className).not.toMatch(/\bpx-0\.5\b/);
  });
});
