import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { buildEditorExtensions } from '../editor/extensions';
import { activeOutlineId, extractOutline } from './outline';

let editor: Editor | null = null;

function create(html: string): Editor {
  editor = new Editor({ extensions: buildEditorExtensions(), content: html });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('document outline', () => {
  it('collects Heading 1–3 blocks in document order', () => {
    const e = create(
      '<h1>Overview</h1><p>intro</p><h2>Goals</h2><h3>Metrics</h3><h4>Ignored</h4><p>body</p>',
    );
    const items = extractOutline(e.state.doc);
    expect(items.map((item) => item.text)).toEqual(['Overview', 'Goals', 'Metrics']);
    expect(items.map((item) => item.level)).toEqual([1, 2, 3]);
    expect(items[0]?.pos).toBe(0);
    expect(items[1]?.pos).toBeGreaterThan(items[0]?.pos ?? 0);
    expect(items[2]?.pos).toBeGreaterThan(items[1]?.pos ?? 0);
  });

  it('skips empty headings and collapses whitespace', () => {
    const e = create('<h1>   </h1><h2>  Project    plan </h2>');
    const items = extractOutline(e.state.doc);
    expect(items).toHaveLength(1);
    expect(items[0]?.text).toBe('Project plan');
  });

  it('tracks the heading that owns the cursor position', () => {
    const e = create('<h1>One</h1><p>a</p><h2>Two</h2><p>b</p><h2>Three</h2>');
    const items = extractOutline(e.state.doc);
    expect(items).toHaveLength(3);

    expect(activeOutlineId(items, 0)).toBe(items[0]?.id);
    expect(activeOutlineId(items, items[1]?.pos ?? 0)).toBe(items[1]?.id);
    expect(activeOutlineId(items, 9999)).toBe(items[2]?.id);
  });
});
