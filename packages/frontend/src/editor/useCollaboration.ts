import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HocuspocusProvider } from '@hocuspocus/provider';
import type * as Y from 'yjs';
import { DEFAULT_DOCUMENT_TITLE, type CommentAnchor, type CommentThread } from '@collabwrite/shared';
import {
  createComment,
  createCommentReply,
  deleteComment,
  listComments,
  updateCommentResolved,
} from '../lib/api';
import { openThreadCount, sortThreads } from '../lib/comments';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';
export type SaveStatus = 'saving' | 'saved' | 'failed';

export interface AwarenessUser {
  clientId: number;
  name: string;
  color: string;
}

export function useCollaborationProvider(collabUrl: string, documentName: string, token?: string) {
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    setAuthError(null);
    const instance = new HocuspocusProvider({
      url: collabUrl,
      name: documentName,
      token,
      onStatus: ({ status: next }) => setStatus(String(next) as ConnectionStatus),
      onAuthenticationFailed: ({ reason }) => setAuthError(reason || 'permission-denied'),
    });

    setProvider(instance);

    return () => {
      instance.destroy();
      setProvider(null);
    };
  }, [collabUrl, documentName, token]);

  return { provider, status, authError };
}

/** Quiet window before a burst of edits settles into "Saved". */
const SAVE_SETTLE_MS = 600;

export function useSaveStatus(provider: HocuspocusProvider | null): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('saved');

  useEffect(() => {
    if (!provider) return;

    let settleTimer: number | undefined;

    const clearSettle = () => {
      if (settleTimer !== undefined) {
        window.clearTimeout(settleTimer);
        settleTimer = undefined;
      }
    };

    // The provider emits `unsyncedChanges` with the number of updates the
    // server has not acknowledged yet — including 0 once the last update is
    // confirmed. Treating every event as "saving" left the indicator spinning
    // forever, so mirror the pending count instead and only show "Saved" after
    // a short quiet window.
    const syncFromProvider = () => {
      clearSettle();
      if (provider.hasUnsyncedChanges) {
        setStatus('saving');
        return;
      }
      settleTimer = window.setTimeout(() => {
        settleTimer = undefined;
        if (!provider.hasUnsyncedChanges) setStatus('saved');
      }, SAVE_SETTLE_MS);
    };

    const markFailed = () => {
      clearSettle();
      setStatus('failed');
    };

    provider.on('synced', syncFromProvider);
    provider.on('unsyncedChanges', syncFromProvider);
    provider.on('connect', syncFromProvider);
    provider.on('status', syncFromProvider);
    provider.on('close', markFailed);
    provider.on('disconnect', markFailed);
    provider.on('authenticationFailed', markFailed);
    syncFromProvider();

    return () => {
      clearSettle();
      provider.off('synced', syncFromProvider);
      provider.off('unsyncedChanges', syncFromProvider);
      provider.off('connect', syncFromProvider);
      provider.off('status', syncFromProvider);
      provider.off('close', markFailed);
      provider.off('disconnect', markFailed);
      provider.off('authenticationFailed', markFailed);
    };
  }, [provider]);

  return status;
}

export function useAwarenessUsers(provider: HocuspocusProvider | null): AwarenessUser[] {
  const [users, setUsers] = useState<AwarenessUser[]>([]);

  useEffect(() => {
    if (!provider) return;
    const { awareness } = provider;
    if (!awareness) return;

    const update = () => {
      const next: AwarenessUser[] = [];
      awareness.getStates().forEach((state, clientId) => {
        const user = (state as { user?: { name?: string; color?: string } }).user;
        if (user?.name) next.push({ clientId, name: user.name, color: user.color ?? '#64748b' });
      });
      setUsers(next);
    };

    awareness.on('change', update);
    update();

    return () => {
      awareness.off('change', update);
    };
  }, [provider]);

  return users;
}

export function useDocumentTitle(doc: Y.Doc | null): [string, (title: string) => void] {
  const [title, setTitleState] = useState(DEFAULT_DOCUMENT_TITLE);

  useEffect(() => {
    if (!doc) return;
    const meta = doc.getMap<string>('meta');
    const update = () => setTitleState(meta.get('title') ?? DEFAULT_DOCUMENT_TITLE);
    meta.observe(update);
    update();
    return () => meta.unobserve(update);
  }, [doc]);

  const setTitle = useCallback(
    (next: string) => {
      if (!doc) return;
      doc.getMap<string>('meta').set('title', next);
    },
    [doc],
  );

  return [title, setTitle];
}

export interface CommentsApi {
  threads: CommentThread[];
  loading: boolean;
  error: string | null;
  openCount: number;
  refresh: () => Promise<void>;
  clearError: () => void;
  addThread: (input: { body: string; anchor?: CommentAnchor | null }) => Promise<CommentThread>;
  addReply: (threadId: string, body: string) => Promise<void>;
  setResolved: (threadId: string, resolved: boolean) => Promise<void>;
  remove: (threadId: string) => Promise<void>;
}

export interface UseCommentsOptions {
  apiUrl: string;
  token: string;
  documentId: string;
  onError?: (message: string) => void;
}

const COMMENT_POLL_INTERVAL_MS = 6000;

/**
 * Comments are stored by the API, not in the Yjs document, so that read-only
 * `comment` users can participate. We poll for collaborators' updates and
 * refresh immediately after local mutations.
 */
export function useComments({ apiUrl, token, documentId, onError }: UseCommentsOptions): CommentsApi {
  const [threads, setThreads] = useState<CommentThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const refreshing = useRef(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const reportError = useCallback((cause: unknown, fallback: string) => {
    const message = cause instanceof Error ? cause.message : fallback;
    if (alive.current) {
      setError(message);
      onErrorRef.current?.(message);
    }
    return message;
  }, []);

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const next = await listComments(apiUrl, token, documentId);
      if (!alive.current) return;
      setThreads(sortThreads(next));
      setError(null);
    } catch (cause) {
      reportError(cause, 'Could not load comments');
    } finally {
      refreshing.current = false;
      if (alive.current) setLoading(false);
    }
  }, [apiUrl, token, documentId, reportError]);

  useEffect(() => {
    alive.current = true;
    setLoading(true);
    void refresh();

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, COMMENT_POLL_INTERVAL_MS);

    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      alive.current = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [refresh]);

  const replaceThread = useCallback((thread: CommentThread) => {
    setThreads((current) => sortThreads(current.map((entry) => (entry.id === thread.id ? thread : entry))));
  }, []);

  const value = useMemo<CommentsApi>(
    () => ({
      threads,
      loading,
      error,
      openCount: openThreadCount(threads),
      refresh,
      clearError: () => setError(null),
      addThread: async (input) => {
        try {
          const thread = await createComment(apiUrl, token, documentId, {
            body: input.body,
            anchor: input.anchor ?? null,
          });
          if (alive.current) setThreads((current) => sortThreads([...current, thread]));
          setError(null);
          return thread;
        } catch (cause) {
          reportError(cause, 'Could not add the comment');
          throw cause;
        }
      },
      addReply: async (threadId, body) => {
        try {
          const thread = await createCommentReply(apiUrl, token, documentId, threadId, { body });
          if (alive.current) replaceThread(thread);
          setError(null);
        } catch (cause) {
          reportError(cause, 'Could not add the reply');
          throw cause;
        }
      },
      setResolved: async (threadId, resolved) => {
        try {
          const thread = await updateCommentResolved(apiUrl, token, documentId, threadId, resolved);
          if (alive.current) replaceThread(thread);
          setError(null);
        } catch (cause) {
          reportError(cause, 'Could not update the comment');
          throw cause;
        }
      },
      remove: async (threadId) => {
        try {
          await deleteComment(apiUrl, token, documentId, threadId);
          if (alive.current) {
            setThreads((current) => current.filter((thread) => thread.id !== threadId));
          }
          setError(null);
        } catch (cause) {
          reportError(cause, 'Could not delete the comment');
          throw cause;
        }
      },
    }),
    [threads, loading, error, refresh, apiUrl, token, documentId, replaceThread, reportError],
  );

  return value;
}
