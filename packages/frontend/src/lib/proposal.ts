import type { Editor, JSONContent } from '@tiptap/core';

export type ProposalMode = 'insert' | 'replace';

export interface ProposalTarget {
  mode: ProposalMode;
  from: number;
  to: number;
  capturedText: string;
  wholeDocument: boolean;
}

export function captureTarget(editor: Editor, mode: ProposalMode): ProposalTarget {
  const { from, to } = editor.state.selection;
  const docSize = editor.state.doc.content.size;
  if (mode === 'insert') {
    return {
      mode,
      from,
      to: from,
      capturedText: '',
      wholeDocument: false,
    };
  }
  return {
    mode,
    from,
    to,
    capturedText: editor.state.doc.textBetween(from, to, '\n', '\n'),
    wholeDocument: from === 0 && to >= docSize,
  };
}

export function fingerprintDocument(editor: Editor): string {
  return JSON.stringify(editor.getJSON());
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function textAtTarget(editor: Editor, target: ProposalTarget): string {
  const docSize = editor.state.doc.content.size;
  const from = clamp(target.from, 0, docSize);
  const to = clamp(target.to, 0, docSize);
  if (to <= from) return '';
  return editor.state.doc.textBetween(from, to, '\n', '\n');
}

export function isProposalStale(editor: Editor, target: ProposalTarget, fingerprint: string): boolean {
  if (fingerprint === fingerprintDocument(editor)) return false;
  if (target.mode === 'replace' && target.capturedText.length > 0) {
    return textAtTarget(editor, target) !== target.capturedText;
  }
  return true;
}

export interface ApplyResult {
  applied: boolean;
  reason?: 'empty' | 'stale';
}

export function applyProposal(
  editor: Editor,
  content: JSONContent[],
  target: ProposalTarget,
  options: { allowStale?: boolean } = {},
): ApplyResult {
  if (content.length === 0) {
    return { applied: false, reason: 'empty' };
  }
  const docSize = editor.state.doc.content.size;
  const from = clamp(target.from, 0, docSize);
  const to = clamp(target.to, 0, docSize);

  const chain = editor.chain().focus();
  if (target.mode === 'insert' || to <= from) {
    chain.insertContentAt(from, content).run();
  } else {
    chain.deleteRange({ from, to }).insertContentAt(from, content).run();
  }
  return { applied: true };
}
