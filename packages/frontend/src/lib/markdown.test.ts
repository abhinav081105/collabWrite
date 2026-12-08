import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { buildEditorExtensions } from '../editor/extensions';
import { markdownToContent, markdownToHtml } from './markdown';

let editor: Editor | null = null;

function schema() {
  editor = new Editor({ extensions: buildEditorExtensions(), content: '<p></p>' });
  return editor.schema;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('markdown conversion', () => {
  it('converts headings into heading nodes instead of literal hashes', () => {
    const content = markdownToContent(schema(), '## Section title');
    expect(content[0]?.type).toBe('heading');
    expect(content[0]?.attrs?.level).toBe(2);
    expect(markdownToHtml(editor!.schema, '## Section title')).toContain('<h2>Section title</h2>');
  });

  it('converts inline emphasis and code into marks', () => {
    const html = markdownToHtml(schema(), '**bold** and *italic* and `code`');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('<code>code</code>');
    expect(html).not.toContain('**');
    expect(html).not.toContain('`');
  });

  it('converts lists into list nodes', () => {
    const bullets = markdownToContent(schema(), '- one\n- two');
    expect(bullets[0]?.type).toBe('bulletList');
    expect(bullets[0]?.content).toHaveLength(2);

    const ordered = markdownToContent(schema(), '1. one\n2. two');
    expect(ordered[0]?.type).toBe('orderedList');
  });

  it('preserves nested list structure', () => {
    const content = markdownToContent(schema(), '- parent\n  - child');
    const list = content[0];
    expect(list?.type).toBe('bulletList');
    const nested = JSON.stringify(list);
    expect(nested).toContain('"bulletList"');
    expect(nested.match(/bulletList/g)?.length).toBe(2);
  });

  it('never leaks literal markdown markers into the output text', () => {
    const html = markdownToHtml(schema(), '# Title\n\n**Bold**\n\n- item');
    expect(html).not.toMatch(/(^|\s)#/);
    expect(html).not.toContain('**');
    expect(html).not.toContain('- item');
  });

  it('handles malformed or unsupported output without throwing', () => {
    expect(() => markdownToHtml(schema(), ':::weird:::\n\n*unclosed')).not.toThrow();
    const html = markdownToHtml(editor!.schema, 'text\n\n~~~');
    expect(typeof html).toBe('string');
  });

  it('escapes raw HTML so no script elements survive', () => {
    const html = markdownToHtml(schema(), 'hello <script>alert(1)</script> world');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('rejects unsafe link protocols', () => {
    const html = markdownToHtml(schema(), '[click](javascript:alert(1))');
    expect(html).not.toMatch(/<a\b/);
    expect(html).not.toContain('href=');
  });

  it('accepts safe links', () => {
    const html = markdownToHtml(schema(), '[site](https://example.com)');
    expect(html).toContain('href="https://example.com"');
  });

  it('renders empty input as nothing', () => {
    expect(markdownToHtml(schema(), '')).toBe('');
    expect(markdownToContent(editor!.schema, '   \n  ')).toEqual([]);
  });
});
