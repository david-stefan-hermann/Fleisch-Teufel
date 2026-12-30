import { describe, expect, it } from 'vitest';
import { UndoHistory } from '@/lib/undoHistory';

/** The history behind "Rückgängig" and "Wiederholen" in the ⋯ of a page without toasts (`HeadMenu`). */
describe('UndoHistory', () => {
  const start = () => {
    const history = new UndoHistory();
    const done: string[] = [];
    const add = (scope: string, label: string, again = true) =>
      history.add(scope, {
        label,
        records: [],
        undo: async () => (done.push(`-${label}`), again),
        redo: async () => (done.push(`+${label}`), true),
      });
    const undo = () => history.run('a', history.last('a')!);
    const redo = () => history.redo('a', history.lastUndone('a')!);
    return { history, done, add, undo, redo };
  };

  it('the newest first, each scope for itself; what fails stays, nothing runs twice', async () => {
    const { history, done, add, undo } = start();
    add('a', 'eins');
    add('b', 'fremd');
    add('a', 'zwei');
    const two = history.last('a')!;
    await Promise.all([history.run('a', two), history.run('a', two)]);
    await history.run('a', two);
    await undo();
    expect(done).toEqual(['-zwei', '-eins']);
    expect(history.last('a')).toBeNull();
    const fail = () => Promise.reject(new Error('voll'));
    history.add('b', { label: 'kaputt', records: [], undo: fail, redo: fail });
    await expect(history.run('b', history.last('b')!)).rejects.toThrow('voll');
    expect(history.last('b')!.label).toBe('kaputt');
    expect(history.lastUndone('b')).toBeNull();
  });

  it('does once more what was taken back last, several in a row, until something new is done', async () => {
    const { history, done, add, undo, redo } = start();
    add('a', 'eins');
    add('a', 'zwei');
    await undo();
    await undo();
    await redo();
    await redo();
    expect(done).toEqual(['-zwei', '-eins', '+eins', '+zwei']);
    expect(history.lastUndone('a')).toBeNull();
    expect(history.last('a')!.label).toBe('zwei');
    await undo();
    add('b', 'fremd');
    expect(history.lastUndone('a')!.label).toBe('zwei');
    add('a', 'drei');
    expect(history.lastUndone('a')).toBeNull();
    add('a', 'ohne Wirkung', false);
    await undo();
    expect(history.lastUndone('a')).toBeNull();
    expect(history.last('a')!.label).toBe('drei');
  });
});
