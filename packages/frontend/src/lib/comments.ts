import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { CommentAnchor, CommentReply, CommentThread } from '@collabwrite/shared';

export type { CommentAnchor, CommentReply, CommentThread };

export const COMMENT_CONTEXT_LENGTH = 40;

/**
 * Captures the current editor selection as a portable comment anchor. The quote
 * and its surrounding context let every client (including read-only commenters)
 * rediscover the same text after the document has been edited.
 */
export function commentAnchorFromSelection(editor: Editor): CommentAnchor | null {
  const { from, to, empty } = editor.state.selection;
  if (empty || to <= from) return null;

  const { doc } = editor.state;
  const quote = doc.textBetween(from, to, ' ');
  if (!quote.trim()) return null;

  return {
    from,
    to,
    quote: quote.slice(0, 2000),
    prefix: doc.textBetween(
      Math.max(0, from - COMMENT_CONTEXT_LENGTH),
      from,
      ' ',
    ),
    suffix: doc.textBetween(
      to,
      Math.min(doc.content.size, to + COMMENT_CONTEXT_LENGTH),
      ' ',
    ),
  };
}

interface AnchorRange {
  from: number;
  to: number;
}

/**
 * Finds a thread's current text range. The captured positions are preferred;
 * if edits moved the text, the quote is searched for and the best-scoring
 * occurrence (matching surrounding context and closest to the old position) wins.
 */
export function resolveCommentAnchor(
  doc: ProseMirrorNode,
  anchor: CommentAnchor,
): AnchorRange | null {
  const quote = anchor.quote;
  if (!quote) return null;

  const size = doc.content.size;
  if (anchor.from >= 0 && anchor.to <= size && anchor.to > anchor.from) {
    if (doc.textBetween(anchor.from, anchor.to, ' ') === quote) {
      return { from: anchor.from, to: anchor.to };
    }
  }

  let bestFrom = -1;
  let bestTo = -1;
  let bestScore = Number.NEGATIVE_INFINITY;

  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;

    const text = node.textBetween(0, node.content.size, ' ');
    let index = text.indexOf(quote);
    while (index !== -1) {
      const from = pos + 1 + index;
      const to = from + quote.length;
      if (to <= size) {
        const contextLength = COMMENT_CONTEXT_LENGTH;
        const before = doc.textBetween(Math.max(0, from - contextLength), from, ' ');
        const after = doc.textBetween(to, Math.min(size, to + contextLength), ' ');
        const score =
          (anchor.prefix && before.endsWith(anchor.prefix) ? 2 : 0) +
          (anchor.suffix && after.startsWith(anchor.suffix) ? 2 : 0) -
          Math.min(Math.abs(from - anchor.from), 1000) / 1000;
        if (score > bestScore) {
          bestFrom = from;
          bestTo = to;
          bestScore = score;
        }
      }
      index = text.indexOf(quote, index + 1);
    }

    // `textBetween` already covered the block's inline content.
    return false;
  });

  return bestFrom >= 0 ? { from: bestFrom, to: bestTo } : null;
}

export function sortThreads(threads: CommentThread[]): CommentThread[] {
  return [...threads].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function openThreadCount(threads: CommentThread[]): number {
  return threads.filter((thread) => !thread.resolved).length;
}
