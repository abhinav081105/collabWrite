import { useEffect, useMemo, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import type { AiRewriteAction } from '@collabwrite/shared';
import { requestRewrite } from '../lib/aiFeatures';
import { mapDocumentText } from '../lib/aiSuggest';
import { markdownToContent, markdownToHtml } from '../lib/markdown';
import {
  applyProposal,
  captureTarget,
  fingerprintDocument,
  isProposalStale,
  type ProposalTarget,
} from '../lib/proposal';

export interface AiQuickActionPopoverProps {
  editor: Editor;
  apiUrl: string;
  action: AiRewriteAction;
  target: ProposalTarget;
  onClose: () => void;
}

const ACTION_LABELS: Record<AiRewriteAction, string> = {
  'fix-grammar': 'Fix grammar',
  'improve-clarity': 'Improve clarity',
  shorten: 'Make shorter',
  format: 'Format selection',
  expand: 'Expand slightly',
};

export function AiQuickActionPopover({
  editor,
  apiUrl,
  action,
  target,
  onClose,
}: AiQuickActionPopoverProps) {
  const [text, setText] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staleWarning, setStaleWarning] = useState(false);

  const context = useMemo(() => {
    const map = mapDocumentText(editor.state.doc);
    let charFrom = -1;
    for (let i = 0; i < map.charToPos.length; i += 1) {
      if (map.charToPos[i]! >= target.from) {
        charFrom = i;
        break;
      }
    }
    if (charFrom === -1) return {};
    const charTo = Math.min(map.text.length, charFrom + target.capturedText.length + 20);
    return {
      contextBefore: map.text.slice(Math.max(0, charFrom - 600), charFrom) || undefined,
      contextAfter: map.text.slice(charTo, charTo + 600) || undefined,
    };
    // Context is captured once when the action is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRewrite(
      apiUrl,
      { action, text: target.capturedText, ...context, role: 'quick-edit' },
      controller.signal,
    )
      .then((result) => {
        setText(result.text);
        setModel(result.model);
        setFingerprint(fingerprintDocument(editor));
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'AI quick action failed');
      });
    return () => controller.abort();
  }, [apiUrl, action, target, context, editor]);

  const position = useMemo(() => {
    const coords = editor.view.coordsAtPos(Math.min(target.to, editor.state.doc.content.size));
    return {
      top: Math.min(coords.bottom + 8, window.innerHeight - 260),
      left: Math.max(12, Math.min(coords.left, window.innerWidth - 340)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, target.from, target.to]);

  const apply = (mode: 'replace' | 'insert') => {
    if (text === null) return;
    let content;
    try {
      content = markdownToContent(editor.schema, text);
    } catch {
      setError('The generated content could not be converted to formatted text.');
      return;
    }
    if (content.length === 0) return;
    const effective: ProposalTarget =
      mode === 'insert'
        ? { ...target, mode: 'insert', from: target.from, to: target.from, capturedText: '' }
        : target;
    if (fingerprint && !staleWarning && isProposalStale(editor, effective, fingerprint)) {
      setStaleWarning(true);
      return;
    }
    applyProposal(editor, content, effective);
    onClose();
  };

  const previewHtml = useMemo(() => {
    if (text === null) return null;
    try {
      return markdownToHtml(editor.schema, text);
    } catch {
      return null;
    }
  }, [editor, text]);

  return (
    <div
      role="dialog"
      aria-label={`AI ${ACTION_LABELS[action]}`}
      style={{ position: 'fixed', top: position.top, left: position.left, width: 328 }}
      className="z-50 rounded-lg border border-indigo-200 bg-white p-3 shadow-lg"
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
        <Sparkles className="h-3.5 w-3.5" /> {ACTION_LABELS[action]}
        {model && <span className="ml-auto font-normal text-slate-400">{model}</span>}
        <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {text === null && !error && (
        <p className="flex items-center gap-2 py-3 text-xs text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating…
        </p>
      )}
      {error && <p className="py-2 text-xs text-rose-600">{error}</p>}
      {text !== null && (
        <>
          <div className="cw-content cw-ai-preview max-h-44 overflow-y-auto rounded border border-slate-100 bg-slate-50 p-2 text-sm text-slate-800">
            {previewHtml !== null ? (
              <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
            ) : (
              <span className="whitespace-pre-wrap">{text}</span>
            )}
          </div>
          {staleWarning && (
            <p className="mt-1.5 text-xs text-amber-700">
              The selection changed since this suggestion was generated. Click Replace again to apply anyway.
            </p>
          )}
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              disabled={text.trim().length === 0}
              onClick={() => apply('replace')}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" /> Replace selection
            </button>
            <button
              type="button"
              disabled={text.trim().length === 0}
              onClick={() => apply('insert')}
              className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              Insert
            </button>
          </div>
        </>
      )}
    </div>
  );
}
