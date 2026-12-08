import type { Editor } from '@tiptap/core';
import { X } from 'lucide-react';
import type { CommentAnchor, CommentThread } from '@collabwrite/shared';
import type { CommentsApi } from '../editor/useCollaboration';
import { resolveCommentAnchor } from '../lib/comments';
import { CommentCard, CommentComposer } from './comments/CommentCard';

export interface CommentsPanelProps {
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

export function CommentsPanel({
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
}: CommentsPanelProps) {
  const active = comments.threads.filter((thread) => !thread.resolved);
  const resolved = comments.threads.filter((thread) => thread.resolved);

  const jumpTo = (thread: CommentThread) => {
    if (!thread.anchor) return;
    const range = resolveCommentAnchor(editor.state.doc, thread.anchor);
    if (!range) return;
    editor.chain().setTextSelection({ from: range.from, to: range.to }).scrollIntoView().run();
    onActivate(thread.id);
  };

  const addGeneralComment = (body: string) => comments.addThread({ body, anchor: null }).then(() => undefined);

  const renderThread = (thread: CommentThread) => (
    <div
      key={thread.id}
      className={activeId === thread.id ? 'rounded-xl ring-2 ring-indigo-100' : ''}
      ref={(element) => {
        if (element && activeId === thread.id) {
          element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }}
    >
      <CommentCard
        thread={thread}
        canComment={canComment}
        canDelete={thread.authorId === currentUserId || isOwner}
        active={thread.id === activeId}
        onActivate={() => onActivate(thread.id)}
        onReply={(body) => comments.addReply(thread.id, body)}
        onToggleResolved={(resolvedState) => comments.setResolved(thread.id, resolvedState)}
        onDelete={() => comments.remove(thread.id)}
        onJump={() => jumpTo(thread)}
      />
    </div>
  );

  return (
    <aside
      className="flex h-full w-full flex-col border-l border-slate-200 bg-slate-50 md:w-80"
      aria-label="Comments"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
        <h2 className="text-sm font-semibold text-slate-700">Comments ({comments.openCount})</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close comments"
          className="rounded p-1 text-slate-400 hover:bg-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {comments.loading && comments.threads.length === 0 && (
          <p className="px-1 py-6 text-center text-sm text-slate-400">Loading comments…</p>
        )}
        {comments.threads.length === 0 && !comments.loading && !draftAnchor && (
          <p className="px-1 py-6 text-center text-sm text-slate-400">
            No comments yet. Select text and add a note for your collaborators.
          </p>
        )}

        {draftAnchor && (
          <CommentComposer
            autoFocus
            quote={draftAnchor.quote}
            onSubmit={onSubmitDraft}
            onCancel={onCancelDraft}
            placeholder="Comment on the selected text…"
          />
        )}

        {active.map(renderThread)}
        {resolved.length > 0 && (
          <p className="px-1 pt-2 text-xs font-medium uppercase tracking-wide text-slate-400">
            Resolved
          </p>
        )}
        {resolved.map(renderThread)}
      </div>

      <div className="border-t border-slate-200 bg-white p-3">
        {comments.error && (
          <div className="mb-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] text-rose-700">
            <span className="min-w-0 flex-1">{comments.error}</span>
            <button type="button" onClick={comments.clearError} className="font-medium hover:underline">
              Dismiss
            </button>
          </div>
        )}
        {canComment ? (
          <CommentComposer onSubmit={addGeneralComment} placeholder="Comment on the document…" />
        ) : (
          <p className="text-center text-xs text-slate-500">Comments are read-only for view access.</p>
        )}
      </div>
    </aside>
  );
}
