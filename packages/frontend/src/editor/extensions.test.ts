import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { buildEditorExtensions } from './extensions';

let editor: Editor | null = null;

function create(content = '<p>hello world</p>'): Editor {
  editor = new Editor({ extensions: buildEditorExtensions(), content });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('editor extensions', () => {
  it('toggles inline marks', () => {
    const e = create('<p>hello</p>');
    e.chain().selectAll().toggleBold().run();
    expect(e.getHTML()).toContain('<strong>hello</strong>');

    e.chain().selectAll().toggleItalic().toggleUnderline().toggleStrike().run();
    const html = e.getHTML();
    expect(html).toContain('<em>');
    expect(html).toContain('<u>');
    expect(html).toContain('<s>');
  });

  it('applies font family, size and colour to the text', () => {
    const e = create('<p>text</p>');
    e.chain().selectAll().setFontFamily('Georgia, serif').setFontSize('20px').setColor('#ff0000').run();
    const html = e.getHTML();
    expect(html).toContain('font-family: Georgia, serif');
    expect(html).toContain('font-size: 20px');
    expect(html).toMatch(/color: (#ff0000|rgb\(255,\s*0,\s*0\))/);
  });

  it('applies highlights and alignment', () => {
    const e = create('<p>text</p>');
    e.chain().selectAll().toggleHighlight({ color: '#ffff00' }).setTextAlign('center').run();
    const html = e.getHTML();
    expect(html).toContain('<mark');
    expect(html).toContain('text-align: center');
  });

  it('applies block-level line spacing', () => {
    const e = create('<p>text</p>');
    e.chain().selectAll().setLineHeight('1.5').run();
    expect(e.getHTML()).toContain('line-height: 1.5');
  });

  it('converts blocks: headings and lists', () => {
    const e = create('<p>heading</p>');
    e.chain().selectAll().setHeading({ level: 2 }).run();
    expect(e.getHTML()).toContain('<h2>heading</h2>');

    const list = create('<p>item</p>');
    list.chain().selectAll().toggleBulletList().run();
    expect(list.getHTML()).toContain('<ul>');
    expect(list.getHTML()).toContain('<li>');
  });

  it('inserts tables and images', () => {
    const e = create('<p>table</p>');
    e.chain().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
    expect(e.getHTML()).toContain('<table');

    const img = create('<p>image</p>');
    img.chain().setImage({ src: 'https://example.com/a.png' }).run();
    expect(img.getHTML()).toContain('<img');
    expect(img.getHTML()).toContain('https://example.com/a.png');
  });

  it('applies and removes links', () => {
    const e = create('<p>link</p>');
    e.chain().selectAll().setLink({ href: 'https://example.com' }).run();
    expect(e.getHTML()).toContain('href="https://example.com"');

    e.chain().selectAll().unsetLink().run();
    expect(e.getHTML()).not.toContain('href="https://example.com"');
  });

  it('supports undo and redo', () => {
    const e = create('<p>start</p>');
    e.chain().focus().insertContent('added').run();
    expect(e.getHTML()).toContain('added');

    e.commands.undo();
    expect(e.getHTML()).not.toContain('added');

    e.commands.redo();
    expect(e.getHTML()).toContain('added');
  });

  it('supports the custom indent extension', () => {
    const e = create('<p>indent me</p>');
    e.chain().selectAll().indent().run();
    expect(e.getHTML()).toContain('data-indent="1"');
    expect(e.getHTML()).toContain('margin-left: 32px');

    e.chain().selectAll().setIndent(3).run();
    expect(e.getHTML()).toContain('data-indent="3"');
    expect(e.getHTML()).toContain('margin-left: 96px');

    e.chain().selectAll().outdent().run();
    expect(e.getHTML()).toContain('data-indent="2"');

    e.chain().selectAll().setIndent(0).run();
    expect(e.getHTML()).not.toContain('data-indent');
  });

  it('supports the custom paragraph spacing extension', () => {
    const e = create('<p>spacing</p>');
    e.chain().selectAll().setParagraphSpacing('medium').run();
    expect(e.getHTML()).toContain('margin-bottom: 0.75rem');
  });

  it('supports the custom title and subtitle blocks', () => {
    const e = create('<p>My Document</p>');
    e.chain().selectAll().setDocumentTitle().run();
    expect(e.getHTML()).toContain('data-document-title');

    e.chain().selectAll().setSubtitle().run();
    expect(e.getHTML()).toContain('data-subtitle');
  });

  it('parses title blocks while leaving plain headings alone', () => {
    const e = create(
      '<h1 data-document-title="true">My Document</h1><p data-subtitle="true">Subtitle</p><h1>Heading</h1>',
    );
    expect(e.getJSON().content?.map((node) => node.type)).toEqual([
      'documentTitle',
      'subtitle',
      'heading',
    ]);
  });

  it('keeps paragraph as the default block type', () => {
    const e = create();
    expect(e.schema.topNodeType.contentMatch.defaultType?.name).toBe('paragraph');
  });

  it('splits a heading into a paragraph, not a title block', () => {
    const e = create('<h1>Heading</h1><p>body</p>');
    const heading = e.state.doc.child(0);
    e.commands.setTextSelection(1 + heading.content.size);
    e.commands.splitBlock();

    const types = e.getJSON().content?.map((node) => node.type);
    expect(types).toEqual(['heading', 'paragraph', 'paragraph']);
    expect(types).not.toContain('documentTitle');
  });

  it('replaces content without appending a title block', () => {
    const e = create('<p>placeholder</p>');
    e.commands.setContent('<h1>Heading</h1><p>body</p>');
    expect(e.getJSON().content?.map((node) => node.type)).toEqual(['heading', 'paragraph']);
  });

  it('inserts page breaks', () => {
    const e = create('<p>before</p>');
    e.chain().setPageBreak().run();
    expect(e.getHTML()).toContain('data-page-break');
  });
});
