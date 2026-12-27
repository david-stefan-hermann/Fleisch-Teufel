import { today, uuidv7, type AssistantTurnRow } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb, type AssistantTurn } from '@/db/dexie';
import { AssistantHistoryPage } from '@/features/assistant/HistoryPage';

/** Mehr → Assistent: "Verwerfen" can be taken back, and a recording that does not play says why. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db, useSession: () => ({ db }) }));
vi.mock('@/components/Page', async (actual) => ({
  ...(await actual<typeof import('@/components/Page')>()),
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
type UndoOptions = { onAutoClose: () => void; onDismiss: () => void };
const undo = vi.hoisted(() => vi.fn<(m: string, back: () => void, options: UndoOptions) => void>());
const error = vi.hoisted(() => vi.fn());
vi.mock('@/lib/notify', () => ({ notify: Object.assign(vi.fn(), { undo, error, success: vi.fn() }) }));

let turns: AssistantTurnRow[];
let audio: () => Promise<Response>;
let outcomes: string[];
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  db = new UserDb(`history-${uuidv7()}`);
  turns = [];
  outcomes = [];
  undo.mockClear();
  error.mockClear();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/audio')) return audio();
    if (init.method === 'PATCH') {
      outcomes.push((JSON.parse(String(init.body)) as { outcome: string }).outcome);
      return json({ ok: true });
    }
    if (url.includes('/turns')) return json({ turns, more: false });
    throw new TypeError('Failed to fetch');
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('"Verwerfen"', () => {
  const recording = (): AssistantTurn => ({
    requestId: uuidv7(),
    createdAt: Date.now(),
    source: 'voice',
    shownDate: today(),
    durationMs: 3000,
    audio: new Uint8Array([1, 2, 3]).buffer,
    audioType: 'audio/webm',
    status: 'failed',
    error: 'Der Server hat zu lange nicht geantwortet',
  });
  const discard = async () => {
    const id = (await db.assistantTurns.add(recording())) as number;
    render(<AssistantHistoryPage />);
    const word = await screen.findByRole('button', { name: 'Verwerfen' });
    // Two taps in a row: one toast.
    fireEvent.click(word);
    fireEvent.click(word);
    await screen.findByText('verworfen');
    expect(undo).toHaveBeenCalledTimes(1);
    return { id, toast: undo.mock.calls[0]! };
  };

  it('is done at once, "Rückgängig" brings the recording back and the server hears nothing', async () => {
    const { id, toast } = await discard();
    expect(toast[0]).toBe('Aufnahme verworfen');
    expect((await db.assistantTurns.get(id))!.audio).toBeUndefined();
    act(() => toast[1]());
    await screen.findByText('fehlgeschlagen');
    const turn = (await db.assistantTurns.get(id))!;
    expect(new Uint8Array(turn.audio!)).toEqual(new Uint8Array([1, 2, 3]));
    expect(screen.getByRole('button', { name: 'Aufnahme abspielen' })).toBeTruthy();
    toast[2].onAutoClose();
    await new Promise((done) => setTimeout(done, 50));
    expect(outcomes).toEqual([]);
  });

  it('the server hears of it when the toast has gone', async () => {
    const { toast } = await discard();
    expect(outcomes).toEqual([]);
    toast[2].onAutoClose();
    await waitFor(() => expect(outcomes).toEqual(['discarded']));
  });
});

describe('playing a recording of the server', () => {
  beforeEach(() => {
    turns = [
      {
        id: uuidv7(),
        createdAt: new Date().toISOString(),
        source: 'voice',
        transcript: 'Eine Banane',
        ops: [],
        question: null,
        reply: null,
        status: 'ok',
        error: null,
        outcome: null,
        hasAudio: true,
      },
    ];
  });
  const play = async () => {
    render(<AssistantHistoryPage />);
    const button = await screen.findByRole<HTMLButtonElement>('button', { name: 'Aufnahme abspielen' });
    fireEvent.click(button);
    return button;
  };

  it('shows the spinner while it is fetched', async () => {
    let answer!: (r: Response) => void;
    audio = () => new Promise((resolve) => (answer = resolve));
    const button = await play();
    expect(button.disabled).toBe(true);
    expect(button.querySelector('[data-slot=spinner]')).not.toBeNull();
    await act(async () => answer(new Response(new Uint8Array([1]))));
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(error).not.toHaveBeenCalled();
    expect(document.querySelector('audio')).not.toBeNull();
  });

  it.each([
    ['offline', () => Promise.reject(new TypeError('Failed to fetch')), 'Keine Verbindung zum Server'],
    [
      'deleted on the server',
      async () => new Response('{}', { status: 404 }),
      'Aufnahme nicht mehr vorhanden',
    ],
    ['a server error', async () => new Response('', { status: 500 }), 'Abspielen nicht möglich'],
  ])('says what failed: %s', async (_name, response, message) => {
    audio = response;
    const button = await play();
    await waitFor(() => expect(error).toHaveBeenCalledWith(message));
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(error).toHaveBeenCalledTimes(1);
  });
});
