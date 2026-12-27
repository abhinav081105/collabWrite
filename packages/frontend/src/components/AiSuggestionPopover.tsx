import { useEffect, useMemo, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Check, Sparkles, X } from 'lucide-react';
import type { InlineAiSuggestion } from '../lib/aiSuggest';

export interface AiSuggestionPopoverProps {
  editor: Editor;
  suggestion: InlineAiSuggestion;
  onAccept: (id: string) => void;
  onDismiss: (id: string) => void;
}

const CATEGORY_LABELS: Record<InlineAiSuggestion['category'], string> = {
  grammar: 'Grammar',
  spelling: 'Spelling',
  clarity: 'Clarity',
  style: 'Style',
  formatting: 'Formatting',
};

export function AiSuggestionPopover({
  editor,
  suggestion,
  onAccept,
  onDismiss,
}: AiSuggestionPopoverProps) {
  const [positionTick, setPositionTick] = useState(0);

  useEffect(() => {
    const update = () => setPositionTick((value) => value + 1);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, []);

  const position = useMemo(() => {
    const coords = editor.view.coordsAtPos(suggestion.to);
    const width = 288;
    return {
      top: Math.min(coords.bottom + 8, window.innerHeight - 190),
      left: Math.max(12, Math.min(coords.left, window.innerWidth - width - 12)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, suggestion.from, suggestion.to, positionTick]);

  return (
    <div
      role="dialog"
      aria-label="AI writing suggestion"
      style={{ position: 'fixed', top: position.top, left: position.left, width: 288 }}
      className="z-50 rounded-lg border border-indigo-200 bg-white p-3 shadow-lg"
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
        <Sparkles className="h-3.5 w-3.5" />
        {CATEGORY_LABELS[suggestion.category]}
      </div>
      <p className="mb-1.5 text-xs text-slate-500 line-through">{suggestion.original}</p>
      <p className="mb-1.5 text-sm font-medium text-slate-900">
        {suggestion.replacement || <span className="italic text-slate-400">(delete)</span>}
      </p>
      {suggestion.explanation && (
        <p className="mb-2 text-xs text-slate-500">{suggestion.explanation}</p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onAccept(suggestion.id)}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-500"
        >
          <Check className="h-3.5 w-3.5" /> Accept
        </button>
        <button
          type="button"
          onClick={() => onDismiss(suggestion.id)}
          className="inline-flex items-center justify-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <X className="h-3.5 w-3.5" /> Dismiss
        </button>
      </div>
    </div>
  );
}
