import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { CommentAnchor, CommentThread } from '@collabwrite/shared';
import type { CommentsApi } from '../editor/useCollaboration';
import { resolveCommentAnchor } from '../lib/comments';
import { CommentCard, CommentComposer } from './comments/CommentCard';

const DRAFT_ID = '__cw_comment_draft__';

interface RailLayout {
  top: number;
  height: number;
  left: number;
  width: number;
  scrollTop: number;
  cards: Record<string, number>;
}

function estimateThreadHeight(thread: CommentThread): number {
  return 104 + (thread.anchor?.quote ? 28 : 0) + thread.replies.length * 58;
}

function sameLayout(a: RailLayout | null, b: RailLayout): boolean {
  if (!a) return false;
  if (
    a.top !== b.top ||
    a.height !== b.height ||
    a.left !== b.left ||
    a.width !== b.width ||
    a.scrollTop !== b.scrollTop
  ) {
    return false;
  }
  const aKeys = Object.keys(a.cards);
  const bKeys = Object.keys(b.cards);
  return aKeys.length === bKeys.length && aKeys.every((key) => a.cards[key] === b.cards[key]);
}

export interface CommentMarginProps {
  comments: CommentsApi;
  editor: Editor;
  canComment: boolean;
  currentUserId: string;
  isOwner: boolean;
  activeId: string | null;
  onActivate: (id: string | null) => void;
  onClose: () => void;
  draftAnchor: CommentAnchor | null;
  onSubmitDraft: (body: string) => Promise<void>;
  onCancelDraft: () => void;
}

/**
 * Google Docs–style comment rail. Cards are positioned in document coordinates
 * (anchor offset + scroll position) and translated with the canvas, so they stay
 * vertically aligned with their highlighted text while the document scrolls.
 */
export function CommentMargin({
  comments,
  editor,
  canComment,
  currentUserId,
  isOwner,
  activeId,
  onActivate,
  onClose,
  draftAnchor,
  onSubmitDraft,
  onCancelDraft,
}: CommentMarginProps) {
  const [layout, setLayout] = useState<RailLayout | null>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());

  const compute = useCallback(() => {
    const canvas = document.querySelector<HTMLElement>('.cw-canvas');
    const contentDom = editor.view.dom;
    if (!canvas || !contentDom) return;

    const canvasRect = canvas.getBoundingClientRect();
    const page =
      contentDom.closest<HTMLElement>('.cw-page') ??
      contentDom.closest<HTMLElement>('.cw-canvas__pageless') ??
      contentDom;
    const pageRect = page.getBoundingClientRect();
    const railWidth = Math.min(320, Math.max(260, Math.round(canvasRect.width * 0.3)));
    const left = Math.min(pageRect.right + 16, window.innerWidth - railWidth - 8);
    if (left < canvasRect.left + 120) {
      setLayout(null);
      return;
    }

    const scrollTop = Math.round(canvas.scrollTop);
    const anchorTops = new Map<string, number>();
    contentDom.querySelectorAll<HTMLElement>('[data-comment-id]').forEach((element) => {
      const id = element.getAttribute('data-comment-id');
      if (!id || anchorTops.has(id)) return;
      const rect = element.getClientRects()[0] ?? element.getBoundingClientRect();
      anchorTops.set(id, Math.round(rect.top - canvasRect.top + scrollTop));
    });

    const items: { id: string; anchorTop: number | null; estimate: number }[] = comments.threads.map(
      (thread) => ({
        id: thread.id,
        anchorTop: anchorTops.get(thread.id) ?? null,
        estimate: estimateThreadHeight(thread),
      }),
    );

    if (draftAnchor) {
      let draftTop = 12;
      try {
        const position = Math.min(
          Math.max(1, draftAnchor.from),
          Math.max(1, editor.state.doc.content.size),
        );
        const coords = editor.view.coordsAtPos(position);
        draftTop = Math.round(coords.top - canvasRect.top + scrollTop);
      } catch {
        draftTop = scrollTop + 12;
      }
      items.push({ id: DRAFT_ID, anchorTop: draftTop, estimate: 210 });
    }

    items.sort(
      (a, b) => (a.anchorTop ?? Number.MAX_SAFE_INTEGER) - (b.anchorTop ?? Number.MAX_SAFE_INTEGER),
    );

    let cursor = 12;
    const cards: Record<string, number> = {};
    for (const item of items) {
      const element = cardRefs.current.get(item.id);
      const measured = element ? Math.round(element.getBoundingClientRect().height) : 0;
      const height = measured > 0 ? measured : item.estimate;
      const top = Math.max(item.anchorTop ?? cursor, cursor);
      cards[item.id] = top;
      cursor = top + height + 10;
    }

    const next: RailLayout = {
      top: Math.round(canvasRect.top),
      height: Math.round(canvasRect.height),
      left: Math.round(left),
      width: railWidth,
      scrollTop,
      cards,
    };
    setLayout((previous) => (sameLayout(previous, next) ? previous : next));
  }, [comments.threads, draftAnchor, editor]);

  useLayoutEffect(() => {
    compute();
  });

  useEffect(() => {
    let frame: number | null = null;
    const schedule = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        compute();
      });
    };

    const canvas = document.querySelector<HTMLElement>('.cw-canvas');
    canvas?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('scroll', schedule, true);
    const onTransaction = () => schedule();
    editor.on('transaction', onTransaction);
    editor.on('selectionUpdate', onTransaction);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    observer?.observe(editor.view.dom);
    document.addEventListener('visibilitychange', schedule);

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      canvas?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('scroll', schedule, true);
      editor.off('transaction', onTransaction);
      editor.off('selectionUpdate', onTransaction);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [compute, editor]);

  const jumpTo = useCallback(
    (thread: CommentThread) => {
      if (!thread.anchor) return;
      const range = resolveCommentAnchor(editor.state.doc, thread.anchor);
      if (!range) return;
      editor.chain().setTextSelection({ from: range.from, to: range.to }).scrollIntoView().run();
      onActivate(thread.id);
    },
    [editor, onActivate],
  );

  if (!layout) return null;

  return (
    <aside
      className="cw-comment-rail"
      aria-label="Comments"
      style={{
        top: layout.top,
        left: layout.left,
        width: layout.width,
        height: layout.height,
      }}
    >
      <div
        className="cw-comment-rail__layer"
        style={{ transform: `translateY(-${layout.scrollTop}px)` }}
      >
        {comments.threads.map((thread) => {
          const top = layout.cards[thread.id];
          if (top === undefined) return null;
          return (
            <div
              key={thread.id}
              className="cw-comment-rail__card"
              style={{ top }}
              ref={(element) => {
                if (element) cardRefs.current.set(thread.id, element);
                else cardRefs.current.delete(thread.id);
              }}
            >
              <CommentCard
                thread={thread}
                canComment={canComment}
                canDelete={thread.authorId === currentUserId || isOwner}
                active={thread.id === activeId}
                onActivate={() => onActivate(thread.id)}
                onReply={(body) => comments.addReply(thread.id, body)}
                onToggleResolved={(resolved) => comments.setResolved(thread.id, resolved)}
                onDelete={() => comments.remove(thread.id)}
                onJump={() => jumpTo(thread)}
              />
            </div>
          );
        })}

        {draftAnchor && layout.cards[DRAFT_ID] !== undefined && (
          <div
            className="cw-comment-rail__card"
            style={{ top: layout.cards[DRAFT_ID] }}
            ref={(element) => {
              if (element) cardRefs.current.set(DRAFT_ID, element);
              else cardRefs.current.delete(DRAFT_ID);
            }}
          >
            <CommentComposer
              autoFocus
              quote={draftAnchor.quote}
              onSubmit={onSubmitDraft}
              onCancel={onCancelDraft}
              placeholder="Comment on the selected text…"
            />
          </div>
        )}

        {comments.threads.length === 0 && !draftAnchor && (
          <div className="cw-comment-rail__empty">
            <p className="font-medium text-slate-600">No comments yet</p>
            <p className="mt-1 text-xs text-slate-400">
              Select text in the document and choose <span className="font-medium">Add comment</span>.
            </p>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="Close comments"
        title="Close comments"
        className="cw-comment-rail__close"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
        </svg>
      </button>

      {comments.error && (
        <div className="cw-comment-rail__error">
          <span className="min-w-0 flex-1">{comments.error}</span>
          <button type="button" onClick={comments.clearError} className="font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}
    </aside>
  );
}
