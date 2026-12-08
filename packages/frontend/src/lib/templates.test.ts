import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getStaticEditorSchema } from '../editor/extensions';
import {
  TemplateError,
  listTemplates,
  parseTemplateFile,
  removeTemplate,
  saveTemplate,
  setPendingTemplate,
  takePendingTemplate,
  templateOutline,
} from './templates';

const schema = getStaticEditorSchema();

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('template parsing', () => {
  it('parses Markdown into editor nodes', async () => {
    const file = new File(['# Title\n\nHello world'], 'report.md', { type: 'text/markdown' });
    const parsed = await parseTemplateFile(file, schema);
    expect(parsed.name).toBe('report');
    expect(parsed.content[0]?.type).toBe('heading');
    expect(parsed.content[0]?.attrs?.level).toBe(1);
  });

  it('parses an HTML template and strips unsafe markup', async () => {
    const file = new File(['<h2>Hi</h2><script>alert(1)</script><p>Body</p>'], 'page.html', {
      type: 'text/html',
    });
    const parsed = await parseTemplateFile(file, schema);
    const types = parsed.content.map((node) => node.type);
    expect(types).toContain('heading');
    expect(types).toContain('paragraph');
    expect(JSON.stringify(parsed.content)).not.toContain('script');
  });

  it('accepts a raw Tiptap JSON document', async () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }],
    };
    const file = new File([JSON.stringify(doc)], 'doc.json', { type: 'application/json' });
    const parsed = await parseTemplateFile(file, schema);
    expect(parsed.content).toHaveLength(1);
    expect(parsed.content[0]?.type).toBe('paragraph');
  });

  it('rejects malformed JSON templates', async () => {
    const file = new File(['{ not json'], 'bad.json', { type: 'application/json' });
    await expect(parseTemplateFile(file, schema)).rejects.toBeInstanceOf(TemplateError);
  });

  it('rejects unsupported extensions', async () => {
    const file = new File(['x'], 'notes.xyz', { type: 'application/octet-stream' });
    await expect(parseTemplateFile(file, schema)).rejects.toBeInstanceOf(TemplateError);
  });
});

describe('template outline', () => {
  it('produces a readable outline with heading markers', async () => {
    const file = new File(['# Report\n\n## Intro\n\nSome text'], 'report.md', { type: 'text/markdown' });
    const { content } = await parseTemplateFile(file, schema);
    const outline = templateOutline(content);
    expect(outline).toContain('Report');
    expect(outline).toContain('## Intro');
    expect(outline).toContain('Some text');
  });
});

describe('template storage', () => {
  it('saves, lists, and removes templates', () => {
    const saved = saveTemplate({ name: 'Letter', content: [{ type: 'paragraph' }] });
    expect(listTemplates()[0]?.id).toBe(saved.id);
    removeTemplate(saved.id);
    expect(listTemplates()).toHaveLength(0);
  });
});

describe('pending template handoff', () => {
  it('round-trips a pending template for one document only', () => {
    setPendingTemplate('doc-1', { name: 'T', content: [{ type: 'paragraph' }] });
    expect(takePendingTemplate('doc-2')).toBeNull();
    const taken = takePendingTemplate('doc-1');
    expect(taken?.name).toBe('T');
    expect(taken?.content).toHaveLength(1);
    expect(takePendingTemplate('doc-1')).toBeNull();
  });
});
