import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface AiGhostOptions {
  onAccept?: () => void;
  onDismiss?: () => void;
}

interface AiGhostStorage {
  text: string | null;
  pos: number | null;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    aiGhost: {
      setAiGhost: (text: string, pos: number) => ReturnType;
      clearAiGhost: () => ReturnType;
    };
  }
}

export const aiGhostPluginKey = new PluginKey('cwAiGhost');

function buildDecoration(doc: ProseMirrorNode, storage: AiGhostStorage): DecorationSet {
  if (!storage.text || storage.pos === null || storage.pos > doc.content.size) {
    return DecorationSet.empty;
  }
  const text = storage.text;
  const widget = Decoration.widget(storage.pos, () => {
    const span = document.createElement('span');
    span.className = 'cw-ai-ghost';
    span.setAttribute('data-ai-ghost', 'true');
    span.textContent = text;
    return span;
  }, { side: 1, inclusiveStart: false, inclusiveEnd: false });
  return DecorationSet.create(doc, [widget]);
}

/** Renders grey inline ghost text at the cursor; Tab accepts, Escape dismisses. */
export const AiGhost = Extension.create<AiGhostOptions, AiGhostStorage>({
  name: 'aiGhost',

  addOptions() {
    return { onAccept: undefined, onDismiss: undefined };
  },

  addStorage() {
    return { text: null, pos: null };
  },

  addCommands() {
    return {
      setAiGhost:
        (text, pos) =>
        ({ tr, dispatch }) => {
          this.storage.text = text;
          this.storage.pos = pos;
          if (dispatch) {
            tr.setMeta('addToHistory', false);
            tr.setMeta(aiGhostPluginKey, { updatedAt: Date.now() });
            dispatch(tr);
          }
          return true;
        },
      clearAiGhost:
        () =>
        ({ tr, dispatch }) => {
          this.storage.text = null;
          this.storage.pos = null;
          if (dispatch) {
            tr.setMeta('addToHistory', false);
            tr.setMeta(aiGhostPluginKey, { cleared: true });
            dispatch(tr);
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const extension = this;
    return [
      new Plugin({
        key: aiGhostPluginKey,
        props: {
          decorations(state) {
            return buildDecoration(state.doc, extension.storage);
          },
          handleKeyDown(_view, event) {
            if (!extension.storage.text) return false;
            if (event.key === 'Tab') {
              event.preventDefault();
              extension.options.onAccept?.();
              return true;
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              extension.options.onDismiss?.();
              return true;
            }
            return false;
          },
        },
      }),
    ];
  },
});
