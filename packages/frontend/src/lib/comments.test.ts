import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import type { CommentThread } from '@collabwrite/shared';
import {
  commentAnchorFromSelection,
  openThreadCount,
  resolveCommentAnchor,
  sortThreads,
} from './comments';

let editor: Editor | null = null;

function create(content = '<p>hello world</p>'): Editor {
  editor = new Editor({ extensions: [StarterKit], content });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

function thread(id: string, overrides: Partial<CommentThread> = {}): CommentThread {
  return {
    id,
    documentId: 'doc-1',
    authorId: 'u1',
    authorName: 'Ada',
    body: 'note',
    anchor: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    resolved: false,
    resolvedByName: null,
    replies: [],
    ...overrides,
  };
}

describe('comment anchors', () => {
  it('captures the current selection with surrounding context', () => {
    const e = create('<p>hello world again</p>');
    e.commands.setTextSelection({ from: 7, to: 12 });

    const anchor = commentAnchorFromSelection(e);
    expect(anchor).not.toBeNull();
    expect(anchor?.from).toBe(7);
    expect(anchor?.to).toBe(12);
    expect(anchor?.quote).toBe('world');
    expect(anchor?.prefix).toContain('hello');
    expect(anchor?.suffix).toContain('again');
  });

  it('returns null for an empty selection', () => {
    const e = create();
    e.commands.setTextSelection(3);
    expect(commentAnchorFromSelection(e)).toBeNull();
  });

  it('resolves anchors from their original positions', () => {
    const e = create('<p>hello world</p>');
    const range = resolveCommentAnchor(e.state.doc, {
      from: 7,
      to: 12,
      quote: 'world',
    });
    expect(range).toEqual({ from: 7, to: 12 });
  });

  it('rediscovers text after edits moved it', () => {
    const e = create('<p>hello world</p>');
    e.commands.insertContentAt(1, 'well ');

    const range = resolveCommentAnchor(e.state.doc, {
      from: 7,
      to: 12,
      quote: 'world',
      prefix: 'well hello ',
      suffix: '',
    });
    expect(range).not.toBeNull();
    expect(e.state.doc.textBetween(range!.from, range!.to, ' ')).toBe('world');
  });

  it('prefers the occurrence with matching context when text repeats', () => {
    const e = create('<p>alpha body beta body gamma</p>');
    const range = resolveCommentAnchor(e.state.doc, {
      from: 0,
      to: 1,
      quote: 'body',
      prefix: 'alpha ',
      suffix: ' beta',
    });
    expect(range).not.toBeNull();
    expect(e.state.doc.textBetween(range!.from, range!.to, ' ')).toBe('body');
    expect(range!.from).toBe(7);
  });

  it('returns null when the quoted text no longer exists', () => {
    const e = create('<p>hello world</p>');
    expect(
      resolveCommentAnchor(e.state.doc, { from: 1, to: 2, quote: 'deleted text' }),
    ).toBeNull();
  });
});

describe('comment thread helpers', () => {
  it('sorts threads chronologically and counts unresolved ones', () => {
    const sorted = sortThreads([
      thread('new', { createdAt: '2026-02-01T00:00:00.000Z' }),
      thread('old', { createdAt: '2026-01-01T00:00:00.000Z' }),
    ]);
    expect(sorted.map((entry) => entry.id)).toEqual(['old', 'new']);

    expect(
      openThreadCount([
        thread('a'),
        thread('b', { resolved: true }),
        thread('c'),
      ]),
    ).toBe(2);
  });
});
