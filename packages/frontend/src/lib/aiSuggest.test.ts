import { afterEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@tiptap/core';
import { buildEditorExtensions } from '../editor/extensions';
import {
  mapDocumentText,
  requestSuggestions,
  resolveSuggestionRange,
  selectSuggestionChunk,
} from './aiSuggest';

let editor: Editor | null = null;

function createEditor(content: string): Editor {
  editor = new Editor({ extensions: buildEditorExtensions(), content });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
  vi.unstubAllGlobals();
});

describe('document text mapping', () => {
  it('maps plain-text character offsets back to ProseMirror positions', () => {
    const instance = createEditor('<p>Hello world, this is teh first.</p><p>Second paragraph.</p>');
    const map = mapDocumentText(instance.state.doc);

    expect(map.text).toBe('Hello world, this is teh first.\nSecond paragraph.');
    expect(map.blocks).toHaveLength(2);
    const start = map.text.indexOf('teh');
    const suggestion = resolveSuggestionRange(instance.state.doc, map, {
      id: 'spelling-1',
      from: start,
      to: start + 3,
      original: 'teh',
      replacement: 'the',
      category: 'spelling',
      explanation: 'Typo',
    });
    expect(suggestion).toMatchObject({ from: expect.any(Number), to: expect.any(Number) });
    expect(instance.state.doc.textBetween(suggestion!.from, suggestion!.to, '\n')).toBe('teh');
  });

  it('rejects a suggestion whose quoted text no longer matches the document', () => {
    const instance = createEditor('<p>Hello world, this is the first.</p>');
    const map = mapDocumentText(instance.state.doc);
    expect(
      resolveSuggestionRange(instance.state.doc, map, {
        id: 'spelling-1',
        from: 0,
        to: 3,
        original: 'teh',
        replacement: 'the',
        category: 'spelling',
        explanation: 'Typo',
      }),
    ).toBeNull();
  });

  it('selects the block at the cursor and supplies neighbouring context', () => {
    const instance = createEditor('<p>First paragraph with plenty of words.</p><p>Second paragraph here.</p>');
    const map = mapDocumentText(instance.state.doc);
    const chunk = selectSuggestionChunk(map, 6, 6);

    expect(chunk?.text).toBe('First paragraph with plenty of words.');
    expect(chunk?.offset).toBe(0);
    expect(chunk?.contextAfter).toContain('Second paragraph here.');
    expect(selectSuggestionChunk(map, 0, instance.state.doc.content.size)?.text).toContain('\n');
  });
});

describe('requestSuggestions', () => {
  it('validates a successful /ai/suggest response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            suggestions: [
              { id: 'grammar-4-8', from: 4, to: 8, original: 'dont', replacement: "don't", category: 'grammar', explanation: 'Apostrophe' },
            ],
            model: 'nvidia/nemotron-3.5-lightning:free',
            fallback: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const result = await requestSuggestions('http://localhost:3001', {
      text: 'She dont like apples.',
      offset: 0,
      role: 'quick-edit',
    });
    expect(result.suggestions).toHaveLength(1);
    expect(result.model).toBe('nvidia/nemotron-3.5-lightning:free');
  });

  it('throws on a failed response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":"nope"}', { status: 502 })));
    await expect(
      requestSuggestions('http://localhost:3001', { text: 'She dont like apples.' }),
    ).rejects.toThrow('AI suggestions failed (502)');
  });
});
