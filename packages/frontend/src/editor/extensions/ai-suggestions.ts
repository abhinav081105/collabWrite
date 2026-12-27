import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { InlineAiSuggestion } from '../../lib/aiSuggest';

export interface AiSuggestionsOptions {
  onSelect?: (id: string) => void;
}

interface AiSuggestionsStorage {
  suggestions: InlineAiSuggestion[];
  activeId: string | null;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    aiSuggestions: {
      /** Displays inline suggestion decorations without modifying the document. */
      setAiSuggestions: (suggestions: InlineAiSuggestion[]) => ReturnType;
      setActiveAiSuggestion: (id: string | null) => ReturnType;
      clearAiSuggestions: () => ReturnType;
    };
  }
}

export const aiSuggestionsPluginKey = new PluginKey('cwAiSuggestions');

function buildDecorations(doc: ProseMirrorNode, storage: AiSuggestionsStorage): DecorationSet {
  const decorations: Decoration[] = [];
  for (const suggestion of storage.suggestions) {
    if (suggestion.to <= suggestion.from || suggestion.to > doc.content.size) continue;
    const classes = ['cw-ai-suggestion', `cw-ai-suggestion--${suggestion.category}`];
    if (suggestion.id === storage.activeId) classes.push('cw-ai-suggestion--active');
    decorations.push(
      Decoration.inline(
        suggestion.from,
        suggestion.to,
        {
          class: classes.join(' '),
          'data-ai-suggestion-id': suggestion.id,
          title: suggestion.explanation || 'AI suggestion',
        },
        { inclusiveStart: false, inclusiveEnd: false },
      ),
    );
  }
  decorations.sort((a, b) => a.from - b.from);
  return DecorationSet.create(doc, decorations);
}

/**
 * Renders AI grammar/style suggestions as clickable inline decorations. Like
 * CommentAnchors, this extension never touches the Yjs document: replacements
 * are applied only when the user accepts a suggestion.
 */
export const AiSuggestions = Extension.create<AiSuggestionsOptions, AiSuggestionsStorage>({
  name: 'aiSuggestions',

  addOptions() {
    return { onSelect: undefined };
  },

  addStorage() {
    return { suggestions: [], activeId: null };
  },

  addCommands() {
    return {
      setAiSuggestions:
        (suggestions) =>
        ({ tr, dispatch }) => {
          const storage = this.storage;
          storage.suggestions = suggestions;
          if (storage.activeId && !suggestions.some((s) => s.id === storage.activeId)) {
            storage.activeId = null;
          }
          if (dispatch) {
            tr.setMeta('addToHistory', false);
            tr.setMeta(aiSuggestionsPluginKey, { updatedAt: Date.now() });
            dispatch(tr);
          }
          return true;
        },
      setActiveAiSuggestion:
        (id) =>
        ({ tr, dispatch }) => {
          this.storage.activeId = id;
          if (dispatch) {
            tr.setMeta('addToHistory', false);
            tr.setMeta(aiSuggestionsPluginKey, { activeId: id });
            dispatch(tr);
          }
          return true;
        },
      clearAiSuggestions:
        () =>
        ({ tr, dispatch }) => {
          this.storage.suggestions = [];
          this.storage.activeId = null;
          if (dispatch) {
            tr.setMeta('addToHistory', false);
            tr.setMeta(aiSuggestionsPluginKey, { cleared: true });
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
        key: aiSuggestionsPluginKey,
        props: {
          decorations(state) {
            return buildDecorations(state.doc, extension.storage);
          },
          handleClick(view, _pos, event) {
            const element = event.target as HTMLElement | null;
            const id =
              element?.closest<HTMLElement>('[data-ai-suggestion-id]')?.getAttribute('data-ai-suggestion-id') ??
              null;
            if (!id) return false;
            extension.storage.activeId = id;
            extension.options.onSelect?.(id);
            const tr = view.state.tr
              .setMeta('addToHistory', false)
              .setMeta(aiSuggestionsPluginKey, { activeId: id });
            view.dispatch(tr);
            return false;
          },
        },
      }),
    ];
  },
});
