import { useMemo } from 'react';
import { ArrowLeft, Loader2, ShieldAlert } from 'lucide-react';
import type { User } from '@collabwrite/shared';
import { getAppConfig } from '../config';
import { collaboratorForUser } from '../lib/identity';
import { navigateToDashboard } from '../lib/routing';
import { clearSession } from '../lib/session';
import { useDocumentAccess } from '../hooks/useDocumentAccess';
import { useCollaborationProvider, type ConnectionStatus } from '../editor/useCollaboration';
import { DocumentView } from './DocumentView';

function PreparingScreen({ status }: { status: ConnectionStatus }) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-3 bg-slate-100 text-slate-500">
      <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      <p className="text-sm">
        {status === 'connecting' ? 'Connecting to the collaboration server…' : 'Preparing editor…'}
      </p>
    </div>
  );
}

function AccessDeniedScreen({ message }: { message: string }) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-3 bg-slate-100 px-4 text-center text-slate-600">
      <ShieldAlert className="h-10 w-10 text-rose-500" />
      <h1 className="text-lg font-semibold text-slate-800">You can’t open this document</h1>
      <p className="max-w-sm text-sm">{message}</p>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={navigateToDashboard}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          <ArrowLeft className="h-4 w-4" /> Back to documents
        </button>
        <button
          type="button"
          onClick={clearSession}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

export interface EditorPageProps {
  documentId: string;
  aiEnabled: boolean;
  token: string;
  user: User;
  share?: string;
}

export function EditorPage({ documentId, aiEnabled, token, user, share }: EditorPageProps) {
  const config = useMemo(getAppConfig, []);
  const collaborator = useMemo(() => collaboratorForUser(user.name, user.id), [user.name, user.id]);
  const access = useDocumentAccess(config.apiUrl, documentId, token, share);
  const { provider, status, authError } = useCollaborationProvider(config.collabUrl, documentId, token);

  if (access.loading) {
    return <PreparingScreen status={status} />;
  }

  if (!access.access) {
    const message = access.forbidden
      ? 'This document doesn’t exist, or you haven’t been granted access. Ask the owner to share it with your account.'
      : access.error ?? 'Something went wrong while loading this document.';
    return <AccessDeniedScreen message={message} />;
  }

  if (authError) {
    return (
      <AccessDeniedScreen
        message={`The collaboration server rejected your connection (${authError}). Try reloading, or ask the owner to grant access.`}
      />
    );
  }

  if (!provider) {
    return <PreparingScreen status={status} />;
  }

  return (
    <DocumentView
      documentId={documentId}
      provider={provider}
      connectionStatus={status}
      user={collaborator}
      userId={user.id}
      aiEnabled={aiEnabled}
      apiUrl={config.apiUrl}
      token={token}
      role={access.access.role}
    />
  );
}
