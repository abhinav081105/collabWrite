// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import { buildDocxDocument, exportDocx } from './exportDocx';

const content: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 1 },
      content: [{ type: 'text', text: 'Report' }],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', marks: [{ type: 'bold' }], text: 'Bold text' },
        { type: 'text', text: ' and ' },
        {
          type: 'text',
          marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
          text: 'a link',
        },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First item' }] }],
        },
      ],
    },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableCell',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cell' }] }],
            },
          ],
        },
      ],
    },
  ],
};

describe('docx export', () => {
  it('builds a document without throwing', () => {
    expect(() => buildDocxDocument(content, 'Report')).not.toThrow();
  });

  it('produces a valid docx (zip) binary', async () => {
    const blob = await exportDocx(content, 'Report');
    expect(blob.size).toBeGreaterThan(0);

    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });
});
