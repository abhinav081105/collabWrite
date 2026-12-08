import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { CommentAnchor } from '@collabwrite/shared';
import { resolveCommentAnchor } from '../../lib/comments';

export interface CommentAnchorThread extends CommentAnchor {
  id: string;
  resolved: boolean;
}

export interface SetCommentAnchorsOptions {
  threads: CommentAnchorThread[];
  activeId: string | null;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    commentAnchors: {
      /**
       * Replaces the comment highlights shown in the document. This is a
       * decoration-only command: it never modifies the document itself, so it
       * works for read-only commenters too.
       */
      setCommentAnchors: (options: SetCommentAnchorsOptions) => ReturnType;
    };
  }
}

interface CommentAnchorsStorage {
  threads: CommentAnchorThread[];
  activeId: string | null;
}

export const commentAnchorsPluginKey = new PluginKey('cwCommentAnchors');

function buildDecorations(
  doc: ProseMirrorNode,
  threads: CommentAnchorThread[],
  activeId: string | null,
): DecorationSet {
  const decorations: Decoration[] = [];

  for (const thread of threads) {
    const range = resolveCommentAnchor(doc, thread);
    if (!range) continue;
    const classes = ['cw-comment-anchor'];
    if (thread.resolved) classes.push('cw-comment-anchor--resolved');
    if (thread.id === activeId) classes.push('cw-comment-anchor--active');
    decorations.push(
      Decoration.inline(
        range.from,
        range.to,
        {
          class: classes.join(' '),
          'data-comment-id': thread.id,
          title: thread.quote,
        },
        { inclusiveStart: false, inclusiveEnd: false },
      ),
    );
  }

  decorations.sort((a, b) => a.from - b.from);
  return DecorationSet.create(doc, decorations);
}

/**
 * Renders anchored comment highlights as ProseMirror decorations. Anchors are
 * stored outside the document, so this extension is purely a view concern.
 */
export const CommentAnchors = Extension.create({
  name: 'commentAnchors',

  addStorage(): CommentAnchorsStorage {
    return { threads: [], activeId: null };
  },

  addCommands() {
    return {
      setCommentAnchors:
        (options) =>
        ({ tr, dispatch }) => {
          const storage = this.storage as CommentAnchorsStorage;
          storage.threads = options.threads;
          storage.activeId = options.activeId;
          if (dispatch) {
            tr.setMeta('addToHistory', false);
            tr.setMeta(commentAnchorsPluginKey, { updatedAt: Date.now() });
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
        key: commentAnchorsPluginKey,
        props: {
          decorations(state) {
            const storage = extension.storage as CommentAnchorsStorage;
            return buildDecorations(state.doc, storage.threads, storage.activeId);
          },
        },
      }),
    ];
  },
});
