import { useCallback, useEffect, useState } from 'react';
import { FilePlus, FileText, LayoutTemplate, LogOut, Search } from 'lucide-react';
import type { DocumentSummary } from '@collabwrite/shared';
import { createDocument, listDocuments } from '../lib/api';
import { navigateTo } from '../lib/routing';
import { clearSession, type Session } from '../lib/session';
import { setPendingTemplate, type PendingTemplate } from '../lib/templates';
import { TemplateLibrary } from './TemplateLibrary';

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const ROLE_LABEL: Record<string, string> = {
  owner: 'Owner',
  edit: 'Can edit',
  comment: 'Can comment',
  view: 'View only',
};

export interface DashboardProps {
  aiEnabled: boolean;
  apiUrl: string;
  session: Session;
}

export function Dashboard({ aiEnabled, apiUrl, session }: DashboardProps) {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joinId, setJoinId] = useState('');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDocuments(await listDocuments(apiUrl, session.token));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, session.token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const startNewDocument = async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const document = await createDocument(apiUrl, session.token);
      navigateTo(document.id);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Failed to create document');
    } finally {
      setCreating(false);
    }
  };

  const useTemplate = async (template: PendingTemplate) => {
    setTemplatesOpen(false);
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const document = await createDocument(apiUrl, session.token, { title: template.name });
      setPendingTemplate(document.id, template);
      navigateTo(document.id);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Failed to create document');
    } finally {
      setCreating(false);
    }
  };

  const joinDocument = (raw: string) => {
    const id = raw.trim();
    if (id) navigateTo(id);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <h1 className="text-lg font-semibold">CollabWrite</h1>
          <div className="flex items-center gap-3">
            <span
              className={
                aiEnabled
                  ? 'rounded-full bg-indigo-100 px-3 py-1 text-xs font-medium text-indigo-800'
                  : 'rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500'
              }
            >
              {aiEnabled ? 'AI: on' : 'AI: off'}
            </span>
            <span className="hidden text-sm text-slate-600 sm:inline">{session.user.name}</span>
            <button
              type="button"
              onClick={clearSession}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <section className="mb-10">
          <h2 className="text-2xl font-semibold">Start a new document</h2>
          <p className="mt-1 text-sm text-slate-500">
            Collaborate in real time. Share with the people you invite — they sign in with their own account.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={creating}
              onClick={() => void startNewDocument()}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
            >
              <FilePlus className="h-4 w-4" /> New blank document
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={() => setTemplatesOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <LayoutTemplate className="h-4 w-4" /> New from template
            </button>
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                joinDocument(joinId);
              }}
            >
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={joinId}
                  onChange={(event) => setJoinId(event.target.value)}
                  placeholder="Open by document ID"
                  className="h-10 w-56 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!joinId.trim()}
                className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Open
              </button>
            </form>
          </div>
        </section>

        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Your documents</h2>
            <button
              type="button"
              onClick={() => void refresh()}
              className="text-sm text-slate-500 hover:text-slate-700"
            >
              Refresh
            </button>
          </div>

          {error && (
            <p className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          )}

          {loading ? (
            <p className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-400">
              Loading documents…
            </p>
          ) : documents.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-400">
              No documents yet. Create one to get started.
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {documents.map((document) => (
                <li key={document.id}>
                  <button
                    type="button"
                    onClick={() => joinDocument(document.id)}
                    className="block w-full rounded-lg border border-slate-200 bg-white p-4 text-left transition-shadow hover:shadow-md"
                  >
                    <span className="mb-3 flex items-center justify-between">
                      <FileText className="h-6 w-6 text-indigo-500" />
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {ROLE_LABEL[document.role] ?? document.role}
                      </span>
                    </span>
                    <span className="block truncate font-medium text-slate-800">{document.title}</span>
                    <span className="mt-1 block font-mono text-xs text-slate-400">#{document.id}</span>
                    <span className="mt-2 block text-xs text-slate-400">
                      Updated {formatUpdatedAt(document.updatedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      {templatesOpen && (
        <TemplateLibrary onClose={() => setTemplatesOpen(false)} onUse={(template) => void useTemplate(template)} />
      )}
    </div>
  );
}
