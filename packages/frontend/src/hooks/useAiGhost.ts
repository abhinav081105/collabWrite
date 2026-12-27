import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Editor } from '@tiptap/core';
import { requestComplete } from '../lib/aiFeatures';

export interface AiGhostActions {
  accept: () => void;
  dismiss: () => void;
}

export interface UseAiGhostOptions {
  editor: Editor | null;
  apiUrl: string;
  enabled: boolean;
  /** Avoid competing with other AI calls on free-tier rate limits. */
  pause?: boolean;
  debounceMs?: number;
  actionsRef: MutableRefObject<AiGhostActions | null>;
}

const DEFAULT_DEBOUNCE_MS = 1400;
const BEFORE_CHARS = 1200;
const AFTER_CHARS = 400;

/** Debounced inline ghost text backed by the fast model. Tab accepts, Escape dismisses. */
export function useAiGhost({
  editor,
  apiUrl,
  enabled,
  pause = false,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  actionsRef,
}: UseAiGhostOptions): { ghostText: string | null } {
  const [ghostText, setGhostText] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const activeRef = useRef<{ pos: number; text: string } | null>(null);
  const dismissedRef = useRef<string | null>(null);
  const runRef = useRef<() => void>(() => {});

  const clear = useCallback(() => {
    activeRef.current = null;
    setGhostText(null);
    if (editor && !editor.isDestroyed) editor.commands.clearAiGhost();
  }, [editor]);

  const dismiss = useCallback(() => {
    const active = activeRef.current;
    if (active) dismissedRef.current = `${active.pos}:${active.text}`;
    clear();
  }, [clear]);

  const accept = useCallback(() => {
    const active = activeRef.current;
    if (!active || !editor || editor.isDestroyed) return;
    if (editor.state.selection.from !== active.pos || editor.state.selection.to !== active.pos) {
      clear();
      return;
    }
    clear();
    editor.chain().focus().insertContentAt(active.pos, active.text).run();
    dismissedRef.current = null;
  }, [editor, clear]);

  actionsRef.current = { accept, dismiss };

  runRef.current = () => {
    if (!editor || editor.isDestroyed || !enabled || pause || !editor.isEditable) return;
    const { from, to } = editor.state.selection;
    if (from !== to) {
      clear();
      return;
    }
    const before = editor.state.doc.textBetween(0, from, '\n');
    if (before.trim().length < 12) {
      clear();
      return;
    }
    const key = `${from}:${before.slice(-80)}`;
    if (dismissedRef.current === key) return;

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const after = editor.state.doc.textBetween(from, editor.state.doc.content.size, '\n');

    requestComplete(
      apiUrl,
      {
        text: before.slice(-BEFORE_CHARS),
        contextAfter: after.slice(0, AFTER_CHARS) || undefined,
        role: 'quick-edit',
        maxTokens: 48,
      },
      controller.signal,
    )
      .then((response) => {
        if (controller.signal.aborted || !editor || editor.isDestroyed) return;
        if (editor.state.selection.from !== from || editor.state.selection.to !== from) return;
        if (!response.text) {
          clear();
          return;
        }
        activeRef.current = { pos: from, text: response.text };
        setGhostText(response.text);
        editor.commands.setAiGhost(response.text, from);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        clear();
      })
      .finally(() => {
        if (controllerRef.current === controller) controllerRef.current = null;
      });
  };

  const schedule = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!enabled || pause) {
      clear();
      return;
    }
    timerRef.current = setTimeout(() => runRef.current(), debounceMs);
  }, [enabled, pause, debounceMs, clear]);

  useEffect(() => {
    if (!editor) return;
    editor.on('selectionUpdate', schedule);
    editor.on('update', schedule);
    if (enabled && !pause) schedule();
    return () => {
      editor.off('selectionUpdate', schedule);
      editor.off('update', schedule);
    };
  }, [editor, schedule, enabled, pause]);

  useEffect(() => {
    if (!enabled || pause) {
      if (timerRef.current) clearTimeout(timerRef.current);
      controllerRef.current?.abort();
      controllerRef.current = null;
      clear();
    }
  }, [enabled, pause, clear]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      controllerRef.current?.abort();
      actionsRef.current = null;
    };
  }, [actionsRef]);

  return { ghostText };
}
