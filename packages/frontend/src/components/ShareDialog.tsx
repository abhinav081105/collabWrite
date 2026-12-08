import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, Loader2, Trash2, UserPlus, X } from 'lucide-react';
import {
  roleAtLeast,
  type DocumentAccessLevel,
  type DocumentDetail,
  type DocumentRole,
} from '@collabwrite/shared';
import {
  createShareLink,
  getDocument,
  removeMember,
  removeShareLink,
  upsertMember,
} from '../lib/api';

const ROLE_LABEL: Record<DocumentRole, string> = {
  view: 'Can view',
  comment: 'Can comment',
  edit: 'Can edit',
};

function shareUrl(documentId: string, token: string): string {
  return `${window.location.origin}${window.location.pathname}?doc=${encodeURIComponent(
    documentId,
  )}&share=${encodeURIComponent(token)}`;
}

export interface ShareDialogProps {
  apiUrl: string;
  token: string;
  documentId: string;
  role: DocumentAccessLevel;
  onClose: () => void;
}

export function ShareDialog({ apiUrl, token, documentId, role, onClose }: ShareDialogProps) {
  const [detail, setDetail] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<DocumentRole>('edit');
  const [linkRole, setLinkRole] = useState<DocumentRole>('view');
  const [copied, setCopied] = useState<string | null>(null);

  const isOwner = role === 'owner';

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDocument(apiUrl, token, documentId)
      .then((next) => {
        if (active) setDetail(next);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Failed to load sharing');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiUrl, token, documentId]);

  const run = useCallback(
    async (action: () => Promise<DocumentDetail>) => {
      setBusy(true);
      setError(null);
      try {
        setDetail(await action());
      } catch (actionError) {
        setError(actionError instanceof Error ? actionError.message : 'Action failed');
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1500);
    } catch {
      setError('Could not access the clipboard');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800">Share document</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          )}

          {isOwner && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const target = email.trim();
                if (!target || busy) return;
                void run(async () => {
                  const next = await upsertMember(apiUrl, token, documentId, target, inviteRole);
                  setEmail('');
                  return next;
                });
              }}
            >
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Invite by email"
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <select
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as DocumentRole)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {(Object.keys(ROLE_LABEL) as DocumentRole[]).map((option) => (
                  <option key={option} value={option}>
                    {ROLE_LABEL[option]}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy || !email.trim()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                Invite
              </button>
            </form>
          )}

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">People with access</h3>
            {loading && !detail ? (
              <p className="text-sm text-slate-400">Loading…</p>
            ) : (
              <ul className="space-y-1">
                {detail && (
                  <li className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-800">
                        {detail.owner.name} <span className="text-slate-400">(you)</span>
                      </span>
                      <span className="block truncate text-xs text-slate-400">{detail.owner.email}</span>
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      Owner
                    </span>
                  </li>
                )}
                {detail?.members.map((member) => (
                  <li
                    key={member.userId}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-800">{member.name}</span>
                      <span className="block truncate text-xs text-slate-400">{member.email}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      {isOwner ? (
                        <select
                          value={member.role}
                          disabled={busy}
                          onChange={(event) =>
                            void run(() =>
                              upsertMember(apiUrl, token, documentId, member.email, event.target.value as DocumentRole),
                            )
                          }
                          className="h-8 rounded border border-slate-300 bg-white px-2 text-xs focus:border-indigo-500 focus:outline-none"
                        >
                          {(Object.keys(ROLE_LABEL) as DocumentRole[]).map((option) => (
                            <option key={option} value={option}>
                              {ROLE_LABEL[option]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-slate-500">{ROLE_LABEL[member.role]}</span>
                      )}
                      {isOwner && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void run(() => removeMember(apiUrl, token, documentId, member.userId))}
                          aria-label={`Remove ${member.name}`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {isOwner && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Share links</h3>
                <div className="flex items-center gap-2">
                  <select
                    value={linkRole}
                    onChange={(event) => setLinkRole(event.target.value as DocumentRole)}
                    className="h-8 rounded border border-slate-300 bg-white px-2 text-xs focus:border-indigo-500 focus:outline-none"
                  >
                    {(Object.keys(ROLE_LABEL) as DocumentRole[]).map((option) => (
                      <option key={option} value={option}>
                        {ROLE_LABEL[option]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => createShareLink(apiUrl, token, documentId, linkRole))}
                    className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-300 px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Link2 className="h-3.5 w-3.5" /> Create link
                  </button>
                </div>
              </div>
              {detail && detail.links.length === 0 ? (
                <p className="text-sm text-slate-400">No share links yet.</p>
              ) : (
                <ul className="space-y-1">
                  {detail?.links.map((link) => {
                    const url = shareUrl(documentId, link.token);
                    return (
                      <li
                        key={link.token}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-mono text-xs text-slate-500">{url}</span>
                          <span className="text-xs text-slate-400">{ROLE_LABEL[link.role]}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void copy(url, link.token)}
                            aria-label="Copy share link"
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                          >
                            {copied === link.token ? (
                              <Check className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void run(() => removeShareLink(apiUrl, token, documentId, link.token))}
                            aria-label="Delete share link"
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {!isOwner && (
            <p className="text-xs text-slate-400">Only the owner can change who has access to this document.</p>
          )}

          {roleAtLeast(role, 'comment') === false && (
            <p className="text-xs text-slate-400">You have view-only access to this document.</p>
          )}
        </div>
      </div>
    </div>
  );
}
