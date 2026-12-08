import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

function exchange(a: Y.Doc, b: Y.Doc): void {
  const updateA = Y.encodeStateAsUpdate(a, Y.encodeStateVector(b));
  const updateB = Y.encodeStateAsUpdate(b, Y.encodeStateVector(a));
  Y.applyUpdate(b, updateA);
  Y.applyUpdate(a, updateB);
}

describe('Yjs convergence', () => {
  it('converges when two clients edit concurrently without losing edits', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();

    a.getText('body').insert(0, 'hello');
    exchange(a, b);
    expect(b.getText('body').toString()).toBe('hello');

    a.getText('body').insert(5, ' world');
    b.getText('body').insert(5, ' there');
    exchange(a, b);

    const textA = a.getText('body').toString();
    const textB = b.getText('body').toString();

    expect(textA).toBe(textB);
    expect(textA).toContain('world');
    expect(textA).toContain('there');
  });

  it('converges regardless of the order updates are applied', () => {
    const source = new Y.Doc();

    const updates: Uint8Array[] = [];
    source.on('update', (update: Uint8Array) => updates.push(update));

    const text = source.getText('body');
    text.insert(0, 'the quick brown fox');
    text.insert(4, 'very ');
    text.delete(9, 5);
    text.insert(text.length, ' jumps');

    const forward = new Y.Doc();
    for (const update of updates) Y.applyUpdate(forward, update);

    const reverse = new Y.Doc();
    for (const update of [...updates].reverse()) Y.applyUpdate(reverse, update);

    expect(forward.getText('body').toString()).toBe(reverse.getText('body').toString());
    expect(forward.getText('body').toString()).toBe(source.getText('body').toString());
  });
});
