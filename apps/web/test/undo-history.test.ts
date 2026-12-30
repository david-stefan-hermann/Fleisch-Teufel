import { describe, expect, it } from 'vitest';
import { UndoHistory } from '@/lib/undoHistory';

/** The history the arrow of a page without toasts takes back from (`UndoButton`). */
describe('UndoHistory', () => {
  it('the newest first, each scope for itself; what fails stays, nothing runs twice', async () => {
    const history = new UndoHistory();
    const done: string[] = [];
    const add = (scope: string, label: string) =>
      history.add(scope, { label, undo: async () => void done.push(label) });
    add('a', 'eins');
    add('b', 'fremd');
    add('a', 'zwei');
    const two = history.last('a')!;
    await history.run('a', two);
    await history.run('a', two);
    await history.run('a', history.last('a')!);
    expect(done).toEqual(['zwei', 'eins']);
    expect(history.last('a')).toBeNull();
    history.add('b', { label: 'kaputt', undo: () => Promise.reject(new Error('voll')) });
    await expect(history.run('b', history.last('b')!)).rejects.toThrow('voll');
    expect(history.last('b')!.label).toBe('kaputt');
  });
});
