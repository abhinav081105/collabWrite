import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CloudUpload, Loader2, Wifi, WifiOff } from 'lucide-react';
import type { AwarenessUser, ConnectionStatus, SaveStatus } from '../editor/useCollaboration';
import { DocumentActionsBar } from './DocumentActionsBar';

const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  connecting: 'Connecting…',
  connected: 'Live',
  disconnected: 'Offline',
};

const CONNECTION_CLASS: Record<ConnectionStatus, string> = {
  connecting: 'bg-amber-100 text-amber-800',
  connected: 'bg-emerald-100 text-emerald-800',
  disconnected: 'bg-rose-100 text-rose-800',
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function TitleInput({
  title,
  onCommit,
  readOnly,
}: {
  title: string;
  onCommit: (title: string) => void;
  readOnly: boolean;
}) {
  const [value, setValue] = useState(title);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setValue(title);
  }, [title]);

  const commit = () => {
    const next = value.trim();
    if (next && next !== title) onCommit(next);
    else setValue(title);
  };

  if (readOnly) {
    return <span className="max-w-[22rem] truncate px-1.5 py-0.5 text-sm font-medium text-slate-800">{title}</span>;
  }

  return (
    <input
      value={value}
      aria-label="Document title"
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        }
      }}
      className="min-w-0 max-w-[22rem] truncate rounded px-1.5 py-0.5 text-sm font-medium text-slate-800 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none"
    />
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === 'saving') {
    return (
      <span className="flex items-center gap-1 text-xs text-slate-500">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span className="hidden sm:inline">Saving…</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="flex items-center gap-1 text-xs text-rose-600">
        <CloudUpload className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Unsaved</span>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 text-xs text-slate-500">
      <Check className="h-3.5 w-3.5 text-emerald-600" />
      <span className="hidden sm:inline">Saved</span>
    </span>
  );
}

function Collaborators({ users }: { users: AwarenessUser[] }) {
  const shown = users.slice(0, 5);
  const extra = users.length - shown.length;
  return (
    <div className="flex items-center -space-x-2">
      {shown.map((user) => (
        <span
          key={user.clientId}
          title={user.name}
          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-semibold text-white"
          style={{ backgroundColor: user.color }}
        >
          {initials(user.name)}
        </span>
      ))}
      {extra > 0 && (
        <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-300 text-[11px] font-semibold text-slate-700">
          +{extra}
        </span>
      )}
    </div>
  );
}

export interface HeaderProps {
  documentId: string;
  title: string;
  onTitleChange: (title: string) => void;
  onOpenDashboard: () => void;
  connectionStatus: ConnectionStatus;
  saveStatus: SaveStatus;
  users: AwarenessUser[];
  aiEnabled: boolean;
  aiOpen: boolean;
  onToggleAi: () => void;
  commentsOpen: boolean;
  commentCount: number;
  onToggleComments: () => void;
  canEdit: boolean;
  onOpenShare: () => void;
}

export function Header(props: HeaderProps) {
  const {
    documentId,
    title,
    onTitleChange,
    onOpenDashboard,
    connectionStatus,
    saveStatus,
    users,
    aiEnabled,
    canEdit,
    ...actions
  } = props;

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button
          type="button"
          onClick={onOpenDashboard}
          title="All documents"
          aria-label="All documents"
          className="inline-flex h-8 items-center gap-1 rounded px-2 text-sm text-slate-600 hover:bg-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="font-semibold text-slate-800">CollabWrite</span>
        </button>

        <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />

        <TitleInput title={title} onCommit={onTitleChange} readOnly={!canEdit} />
        <span className="hidden font-mono text-xs text-slate-400 md:inline">#{documentId}</span>

        <div className="ml-auto flex items-center gap-3">
          <SaveIndicator status={saveStatus} />
          <span
            className={`hidden items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium sm:flex ${CONNECTION_CLASS[connectionStatus]}`}
          >
            {connectionStatus === 'connected' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {CONNECTION_LABEL[connectionStatus]}
          </span>
          <span
            className={
              aiEnabled
                ? 'hidden rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-medium text-indigo-800 lg:inline'
                : 'hidden rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500 lg:inline'
            }
            title={aiEnabled ? 'AI assistance is available' : 'AI assistance is disabled'}
          >
            {aiEnabled ? 'AI on' : 'AI off'}
          </span>
          <Collaborators users={users} />
          <DocumentActionsBar aiEnabled={aiEnabled && canEdit} {...actions} />
        </div>
      </div>
    </header>
  );
}
