import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { buildEditorExtensions } from '../editor/extensions';
import { markdownToContent } from './markdown';
import {
  applyProposal,
  captureTarget,
  fingerprintDocument,
  isProposalStale,
  textAtTarget,
} from './proposal';

let editor: Editor | null = null;

function create(content: string): Editor {
  editor = new Editor({ extensions: buildEditorExtensions(), content });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('proposal targets', () => {
  it('captures an insertion point when the selection is empty', () => {
    const e = create('<p>hello</p>');
    e.commands.setTextSelection(1);
    const target = captureTarget(e, 'insert');
    expect(target.mode).toBe('insert');
    expect(target.from).toBe(1);
    expect(target.wholeDocument).toBe(false);
  });

  it('captures the selected text for a replace target', () => {
    const e = create('<p>hello world</p>');
    e.commands.setTextSelection({ from: 1, to: 6 });
    const target = captureTarget(e, 'replace');
    expect(target.capturedText).toBe('hello');
    expect(target.wholeDocument).toBe(false);
  });

  it('flags a whole-document replacement', () => {
    const e = create('<p>hello</p>');
    e.commands.selectAll();
    const target = captureTarget(e, 'replace');
    expect(target.wholeDocument).toBe(true);
  });

  it('applies converted nodes at an insertion point without literal markdown', () => {
    const e = create('<p></p>');
    const content = markdownToContent(e.schema, '## Title\n\n- one\n- two');
    const target = { mode: 'insert' as const, from: 0, to: 0, capturedText: '', wholeDocument: false };
    const result = applyProposal(e, content, target);
    expect(result.applied).toBe(true);
    const html = e.getHTML();
    expect(html).toContain('<h2>Title</h2>');
    expect(html).toContain('<ul>');
    expect(html).not.toContain('##');
    expect(html).not.toContain('- one');
  });

  it('replaces only the targeted range', () => {
    const e = create('<p>before hello after</p>');
    e.commands.setTextSelection({ from: 8, to: 13 });
    const target = captureTarget(e, 'replace');
    const content = markdownToContent(e.schema, '**there**');
    applyProposal(e, content, target);
    const text = e.state.doc.textBetween(0, e.state.doc.content.size, '\n');
    expect(text).toContain('before');
    expect(text).toContain('after');
    expect(text).toContain('there');
    expect(text).not.toContain('hello');
    expect(e.getHTML()).toContain('<strong>there</strong>');
  });

  it('refuses to apply empty content', () => {
    const e = create('<p>hello</p>');
    const target = { mode: 'insert' as const, from: 1, to: 1, capturedText: '', wholeDocument: false };
    const result = applyProposal(e, [], target);
    expect(result.applied).toBe(false);
    expect(result.reason).toBe('empty');
  });

  it('detects stale proposals after concurrent edits', () => {
    const e = create('<p>hello world</p>');
    e.commands.setTextSelection({ from: 1, to: 6 });
    const target = captureTarget(e, 'replace');
    const fingerprint = fingerprintDocument(e);

    expect(isProposalStale(e, target, fingerprint)).toBe(false);

    e.commands.setTextSelection(1);
    e.commands.insertContent('X');
    expect(isProposalStale(e, target, fingerprint)).toBe(true);
  });

  it('keeps a replace proposal valid when the edited range is untouched', () => {
    const e = create('<p>keep me</p><p>other</p>');
    e.commands.setTextSelection({ from: 1, to: 8 });
    const target = captureTarget(e, 'replace');
    const fingerprint = fingerprintDocument(e);

    e.commands.setTextSelection(e.state.doc.content.size);
    e.commands.insertContent(' changed');
    expect(isProposalStale(e, target, fingerprint)).toBe(false);
    expect(textAtTarget(e, target)).toBe('keep me');
  });
});
