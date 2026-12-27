import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { AiChatRole } from '@collabwrite/shared';
import {
  mapDocumentText,
  requestSuggestions,
  resolveSuggestionRange,
  selectSuggestionChunk,
  suggestionKey,
  type InlineAiSuggestion,
} from '../lib/aiSuggest';

export interface UseAiSuggestionsOptions {
  editor: Editor | null;
  apiUrl: string;
  enabled: boolean;
  role?: AiChatRole;
  debounceMs?: number;
  activeId: string | null;
  onActiveIdChange: (id: string | null) => void;
}

export interface AiSuggestionsController {
  suggestions: InlineAiSuggestion[];
  activeSuggestion: InlineAiSuggestion | null;
  loading: boolean;
  error: string | null;
  accept: (id: string) => void;
  dismiss: (id: string) => void;
  refresh: () => void;
}

const DEFAULT_DEBOUNCE_MS = 2000;

/**
 * Debounced live grammar/style checks. Suggestions are decorations only; a
 * single transaction replaces text when the user accepts one.
 */
export function useAiSuggestions({
  editor,
  apiUrl,
  enabled,
  role = 'quick-edit',
  debounceMs = DEFAULT_DEBOUNCE_MS,
  activeId,
  onActiveIdChange,
}: UseAiSuggestionsOptions): AiSuggestionsController {
  const [suggestions, setSuggestions] = useState<InlineAiSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const lastKeyRef = useRef<string | null>(null);
  const dismissedRef = useRef<Set<string>>(new Set());
  const runRef = useRef<() => void>(() => {});

  const applySuggestions = useCallback(
    (next: InlineAiSuggestion[]) => {
      setSuggestions(next);
      if (editor && !editor.isDestroyed) editor.commands.setAiSuggestions(next);
    },
    [editor],
  );

  runRef.current = () => {
    if (!editor || editor.isDestroyed || !enabled || !editor.isEditable) return;
    const map = mapDocumentText(editor.state.doc);
    const chunk = selectSuggestionChunk(map, editor.state.selection.from, editor.state.selection.to);
    if (!chunk) {
      applySuggestions([]);
      return;
    }
    const key = `${chunk.offset}:${chunk.text}`;
    if (key === lastKeyRef.current) return;

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);

    requestSuggestions(apiUrl, { ...chunk, role }, controller.signal)
      .then((response) => {
        if (controller.signal.aborted || !editor || editor.isDestroyed) return;
        const currentMap = mapDocumentText(editor.state.doc);
        const resolved = response.suggestions
          .filter(
            (item) =>
              !dismissedRef.current.has(suggestionKey(item)) &&
              !dismissedRef.current.has(`${item.original}=>${item.replacement}`),
          )
          .map((item) => resolveSuggestionRange(editor.state.doc, currentMap, item))
          .filter((item): item is InlineAiSuggestion => item !== null);
        lastKeyRef.current = key;
        applySuggestions(resolved);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'AI suggestions unavailable');
        applySuggestions([]);
      })
      .finally(() => {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
          setLoading(false);
        }
      });
  };

  useEffect(() => {
    if (!editor) return;
    const schedule = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => runRef.current(), debounceMs);
    };
    editor.on('update', schedule);
    if (enabled) schedule();
    return () => {
      editor.off('update', schedule);
    };
  }, [editor, enabled, debounceMs]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.commands.setActiveAiSuggestion(activeId);
  }, [editor, activeId]);

  useEffect(() => {
    if (enabled) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    controllerRef.current?.abort();
    controllerRef.current = null;
    setLoading(false);
    setError(null);
    applySuggestions([]);
    onActiveIdChange(null);
  }, [enabled, applySuggestions, onActiveIdChange]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      controllerRef.current?.abort();
    };
  }, []);

  const accept = useCallback(
    (id: string) => {
      const target = suggestions.find((item) => item.id === id);
      if (!target || !editor || editor.isDestroyed) return;
      dismissedRef.current.add(suggestionKey(target));
      dismissedRef.current.add(`${target.original}=>${target.replacement}`);
      editor
        .chain()
        .focus()
        .insertContentAt({ from: target.from, to: target.to }, target.replacement)
        .run();
      lastKeyRef.current = null;
      onActiveIdChange(null);
    },
    [editor, suggestions, onActiveIdChange],
  );

  const dismiss = useCallback(
    (id: string) => {
      const target = suggestions.find((item) => item.id === id);
      if (target) dismissedRef.current.add(suggestionKey(target));
      const next = suggestions.filter((item) => item.id !== id);
      applySuggestions(next);
      if (activeId === id) onActiveIdChange(null);
    },
    [suggestions, applySuggestions, activeId, onActiveIdChange],
  );

  const refresh = useCallback(() => {
    lastKeyRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    runRef.current();
  }, []);

  return {
    suggestions,
    activeSuggestion: suggestions.find((item) => item.id === activeId) ?? null,
    loading,
    error,
    accept,
    dismiss,
    refresh,
  };
}
