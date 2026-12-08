import { useState, type ReactNode } from 'react';
import { Check, CheckCheck, CornerDownRight, Send, Trash2, X } from 'lucide-react';
import type { CommentThread } from '@collabwrite/shared';

const AVATAR_COLORS = ['#4f46e5', '#0891b2', '#059669', '#d97706', '#dc2626', '#7c3aed'];

export function commentAvatarColor(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length] ?? AVATAR_COLORS[0]!;
}

export function formatCommentTime(iso: string): string {
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  if (!Number.isFinite(diff)) return '';
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-[10px] font-semibold text-white"
      style={{ backgroundColor: commentAvatarColor(name) }}
      aria-hidden="true"
    >
      {name.trim().slice(0, 1).toUpperCase() || '?'}
    </span>
  );
}

function IconButton({
  label,
  onClick,
  children,
  tone = 'default',
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  tone?: 'default' | 'danger';
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={[
        'rounded p-1 transition-colors hover:bg-slate-100',
        tone === 'danger' ? 'text-slate-400 hover:text-rose-600' : 'text-slate-400 hover:text-slate-700',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

export interface CommentCardProps {
  thread: CommentThread;
  canComment: boolean;
  canDelete: boolean;
  active?: boolean;
  onActivate?: () => void;
  onReply: (body: string) => Promise<void>;
  onToggleResolved: (resolved: boolean) => Promise<void>;
  onDelete: () => Promise<void>;
  onJump?: () => void;
}

export function CommentCard({
  thread,
  canComment,
  canDelete,
  active = false,
  onActivate,
  onReply,
  onToggleResolved,
  onDelete,
  onJump,
}: CommentCardProps) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={[
        'cw-comment-card rounded-xl border bg-white text-sm shadow-md transition-shadow',
        active ? 'border-indigo-300 ring-2 ring-indigo-100' : 'border-slate-200 hover:shadow-lg',
        thread.resolved ? 'opacity-75' : '',
      ].join(' ')}
      onMouseDown={() => onActivate?.()}
      onClick={() => onActivate?.()}
    >
      <div className="flex items-start gap-2 p-3">
        <Avatar name={thread.authorName} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="truncate text-[13px] font-semibold text-slate-800">
              {thread.authorName}
            </span>
            <span className="flex-none text-[11px] text-slate-400">
              {formatCommentTime(thread.createdAt)}
            </span>
          </div>

          {thread.anchor?.quote && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onJump?.();
              }}
              title={onJump ? 'Jump to highlighted text' : undefined}
              className="mt-1 block w-full truncate rounded border-l-2 border-amber-400 bg-amber-50/60 px-2 py-1 text-left text-xs italic text-slate-500 hover:bg-amber-50"
            >
              “{thread.anchor.quote}”
            </button>
          )}

          <p
            className={[
              'mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-700',
              thread.resolved ? 'line-through' : '',
            ].join(' ')}
          >
            {thread.body}
          </p>
        </div>

        <div className="flex flex-none items-center gap-0.5">
          {canComment && (
            <IconButton
              label={thread.resolved ? 'Reopen thread' : 'Resolve thread'}
              onClick={() => void run(() => onToggleResolved(!thread.resolved))}
            >
              {thread.resolved ? (
                <CheckCheck className="h-4 w-4 text-emerald-600" />
              ) : (
                <Check className="h-4 w-4" />
              )}
            </IconButton>
          )}
          {canDelete && (
            <IconButton label="Delete comment" tone="danger" onClick={() => void run(onDelete)}>
              <Trash2 className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      </div>

      {thread.replies.length > 0 && (
        <div className="space-y-2 border-t border-slate-100 px-3 py-2">
          {thread.replies.map((reply) => (
            <div key={reply.id} className="flex items-start gap-2">
              <CornerDownRight className="mt-1 h-3.5 w-3.5 flex-none text-slate-300" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="truncate text-xs font-medium text-slate-700">{reply.authorName}</span>
                  <span className="flex-none text-[10px] text-slate-400">
                    {formatCommentTime(reply.createdAt)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">
                  {reply.body}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {error && <p className="px-3 pb-2 text-xs text-rose-600">{error}</p>}

      {canComment &&
        (replyOpen ? (
          <div className="border-t border-slate-100 p-2">
            <textarea
              autoFocus
              value={replyBody}
              onChange={(event) => setReplyBody(event.target.value)}
              placeholder="Reply…"
              rows={2}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setReplyOpen(false);
                  setReplyBody('');
                }
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  if (!replyBody.trim()) return;
                  void run(async () => {
                    await onReply(replyBody.trim());
                    setReplyBody('');
                    setReplyOpen(false);
                  });
                }
              }}
              className="w-full resize-none rounded-lg border border-slate-300 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <div className="mt-1 flex justify-end gap-1">
              <button
                type="button"
                onClick={() => {
                  setReplyOpen(false);
                  setReplyBody('');
                }}
                className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !replyBody.trim()}
                onClick={() =>
                  void run(async () => {
                    await onReply(replyBody.trim());
                    setReplyBody('');
                    setReplyOpen(false);
                  })
                }
                className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-xs font-medium text-white disabled:opacity-40"
              >
                <Send className="h-3 w-3" /> Reply
              </button>
            </div>
          </div>
        ) : (
          <div className="border-t border-slate-100 px-3 py-1.5">
            <button
              type="button"
              onClick={() => setReplyOpen(true)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Reply
            </button>
          </div>
        ))}
    </article>
  );
}

export interface CommentComposerProps {
  onSubmit: (body: string) => Promise<void>;
  onCancel?: () => void;
  quote?: string | null;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}

export function CommentComposer({
  onSubmit,
  onCancel,
  quote,
  placeholder = 'Add a comment…',
  autoFocus = false,
  className = '',
}: CommentComposerProps) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(body.trim());
      setBody('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the comment');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={['rounded-xl border border-slate-200 bg-white p-2 shadow-md', className].join(' ')}>
      {quote && (
        <blockquote className="mb-2 max-h-20 overflow-y-auto border-l-2 border-amber-400 bg-amber-50/60 px-2 py-1 text-xs italic text-slate-500">
          “{quote}”
        </blockquote>
      )}
      <textarea
        autoFocus={autoFocus}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={placeholder}
        rows={3}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && onCancel) {
            event.stopPropagation();
            onCancel();
          }
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void submit();
          }
        }}
        className="w-full resize-none rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
      />
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
      <div className="mt-1 flex items-center justify-end gap-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
          >
            <X className="h-3.5 w-3.5" /> Cancel
          </button>
        )}
        <button
          type="button"
          disabled={busy || !body.trim()}
          onClick={() => void submit()}
          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" /> Comment
        </button>
      </div>
    </div>
  );
}
