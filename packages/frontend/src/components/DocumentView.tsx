import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import { AlertTriangle } from 'lucide-react';
import {
  roleAtLeast,
  type AiRewriteAction,
  type CommentAnchor,
  type DocumentAccessLevel,
} from '@collabwrite/shared';
import { buildEditorExtensions } from '../editor/extensions';
import {
  useAwarenessUsers,
  useComments,
  useDocumentTitle,
  useSaveStatus,
  type ConnectionStatus,
} from '../editor/useCollaboration';
import type { Collaborator } from '../lib/identity';
import { commentAnchorFromSelection } from '../lib/comments';
import { captureTarget, type ProposalTarget } from '../lib/proposal';
import { rememberDocument } from '../lib/recentDocuments';
import { createDocument } from '../lib/api';
import { exportDocx } from '../lib/exportDocx';
import { downloadBlob, safeFileName } from '../lib/download';
import { estimatePageCount } from '../lib/pageLayout';
import { navigateTo, navigateToDashboard, navigateToProfile } from '../lib/routing';
import { takePendingTemplate } from '../lib/templates';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useViewPreferences } from '../hooks/useViewPreferences';
import { FormatToolbar } from './FormatToolbar';
import { Header } from './Header';
import { DocumentMenuBar } from './DocumentMenuBar';
import { DocumentOutline } from './DocumentOutline';
import { DocumentCanvas } from './DocumentCanvas';
import { SelectionBubbleMenu } from './SelectionBubbleMenu';
import { CommentMargin } from './CommentMargin';
import { CommentsPanel } from './CommentsPanel';
import { AiPanel } from './AiPanel';
import { AiSuggestionPopover } from './AiSuggestionPopover';
import { AiQuickActionPopover } from './AiQuickActionPopover';
import { VoiceAssistant } from './VoiceAssistant';
import { useAiSuggestions } from '../hooks/useAiSuggestions';
import { useAiGhost, type AiGhostActions } from '../hooks/useAiGhost';
import { ShareDialog } from './ShareDialog';

export interface DocumentViewProps {
  documentId: string;
  provider: HocuspocusProvider;
  connectionStatus: ConnectionStatus;
  user: Collaborator;
  userId: string;
  apiUrl: string;
  token: string;
  role: DocumentAccessLevel;
}

function useDocStats(editor: ReturnType<typeof useEditor>) {
  return useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      words: current.storage.characterCount?.words?.() ?? 0,
      characters: current.storage.characterCount?.characters?.() ?? 0,
    }),
  });
}

export function DocumentView({
  documentId,
  provider,
  connectionStatus,
  user,
  userId,
  apiUrl,
  token,
  role,
}: DocumentViewProps) {
  const canEdit = roleAtLeast(role, 'edit');
  const canComment = roleAtLeast(role, 'comment');
  const seededRef = useRef(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [draftAnchor, setDraftAnchor] = useState<CommentAnchor | null>(null);
  const [aiSuggestionsEnabled, setAiSuggestionsEnabled] = useState(true);
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [quickAction, setQuickAction] = useState<{
    action: AiRewriteAction;
    target: ProposalTarget;
  } | null>(null);
  const [aiInitialInstruction, setAiInitialInstruction] = useState('');
  const [aiPanelKey, setAiPanelKey] = useState(0);
  const ghostActionsRef = useRef<AiGhostActions | null>(null);

  const editor = useEditor({
    extensions: buildEditorExtensions({
      collaboration: { document: provider.document, provider, user },
      aiSuggestionsOnSelect: setActiveSuggestionId,
      aiGhostOnAccept: () => ghostActionsRef.current?.accept(),
      aiGhostOnDismiss: () => ghostActionsRef.current?.dismiss(),
    }),
    editable: canEdit,
    editorProps: {
      attributes: {
        class: 'cw-content',
        spellcheck: 'true',
      },
    },
  });

  const [title, setTitle] = useDocumentTitle(provider.document);
  const comments = useComments({
    apiUrl,
    token,
    documentId,
    onError: (message) => setActionError(message),
  });
  const saveStatus = useSaveStatus(provider);
  const users = useAwarenessUsers(provider);
  const stats = useDocStats(editor);
  const aiSuggestions = useAiSuggestions({
    editor,
    apiUrl,
    enabled: aiSuggestionsEnabled && canEdit,
    activeId: activeSuggestionId,
    onActiveIdChange: setActiveSuggestionId,
  });
  const aiGhost = useAiGhost({
    editor,
    apiUrl,
    enabled: aiSuggestionsEnabled && canEdit,
    pause: aiSuggestions.loading,
    actionsRef: ghostActionsRef,
  });

  const view = useViewPreferences();
  const wideEnoughForRail = useMediaQuery('(min-width: 1180px)');
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const commentRailVisible = commentsOpen && wideEnoughForRail;
  const isOwner = role === 'owner';

  const commentAnchors = useMemo(
    () =>
      comments.threads.flatMap((thread) =>
        thread.anchor
          ? [
              {
                id: thread.id,
                from: thread.anchor.from,
                to: thread.anchor.to,
                quote: thread.anchor.quote,
                prefix: thread.anchor.prefix,
                suffix: thread.anchor.suffix,
                resolved: thread.resolved,
              },
            ]
          : [],
      ),
    [comments.threads],
  );

  useEffect(() => {
    editor.commands.setCommentAnchors({ threads: commentAnchors, activeId: activeCommentId });
  }, [editor, commentAnchors, activeCommentId]);

  useEffect(() => {
    editor.setEditable(canEdit);
  }, [editor, canEdit]);

  useEffect(() => {
    rememberDocument(documentId, title);
  }, [documentId, title]);

  useEffect(() => {
    if (!editor || seededRef.current || !canEdit) return;
    const applyPending = () => {
      if (seededRef.current) return;
      const pending = takePendingTemplate(documentId);
      if (!pending) {
        seededRef.current = true;
        return;
      }
      if (editor.state.doc.content.size > 2) {
        seededRef.current = true;
        return;
      }
      editor.commands.setContent({ type: 'doc', content: pending.content });
      seededRef.current = true;
    };

    if (provider.isSynced) applyPending();
    const onSynced = () => applyPending();
    provider.on('synced', onSynced);
    return () => {
      provider.off('synced', onSynced);
    };
  }, [editor, provider, documentId, canEdit]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleComments = useCallback(() => {
    setAiOpen(false);
    setCommentsOpen((open) => {
      if (open) setDraftAnchor(null);
      return !open;
    });
  }, []);

  const addCommentFromSelection = useCallback(() => {
    const anchor = commentAnchorFromSelection(editor);
    setAiOpen(false);
    setCommentsOpen(true);
    setActiveCommentId(null);
    setDraftAnchor(anchor);
  }, [editor]);

  const submitDraft = useCallback(
    async (body: string) => {
      const thread = await comments.addThread({ body, anchor: draftAnchor });
      setActiveCommentId(thread.id);
      setDraftAnchor(null);
    },
    [comments, draftAnchor],
  );

  const cancelDraft = useCallback(() => setDraftAnchor(null), []);

  useEffect(() => {
    const dom = editor.view.dom;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest<HTMLElement>('[data-comment-id]');
      const id = anchor?.getAttribute('data-comment-id');
      if (!id) return;
      setCommentsOpen(true);
      setActiveCommentId(id);
    };
    dom.addEventListener('click', onClick);
    return () => dom.removeEventListener('click', onClick);
  }, [editor]);

  const toggleAi = useCallback(() => {
    setCommentsOpen(false);
    setAiOpen((open) => !open);
  }, []);

  const askAiFromSelection = useCallback(() => {
    setCommentsOpen(false);
    setAiOpen(true);
  }, []);

  const startQuickAction = useCallback(
    (action: AiRewriteAction) => {
      if (!editor || editor.state.selection.empty) return;
      const target = captureTarget(editor, 'replace');
      if (!target.capturedText.trim()) return;
      setVoiceOpen(false);
      setQuickAction({ action, target });
    },
    [editor],
  );

  const runVoiceCommand = useCallback((instruction: string) => {
    setAiInitialInstruction(instruction);
    setAiPanelKey((value) => value + 1);
    setAiOpen(true);
    setCommentsOpen(false);
  }, []);

  const toggleVoice = useCallback(() => setVoiceOpen((open) => !open), []);

  const handleNewDocument = useCallback(() => {
    setActionError(null);
    createDocument(apiUrl, token)
      .then((document) => navigateTo(document.id))
      .catch((error: unknown) => {
        setActionError(
          error instanceof Error ? error.message : 'Could not create a new document',
        );
      });
  }, [apiUrl, token]);

  const handleExportDocx = useCallback(async () => {
    setExporting(true);
    try {
      const blob = await exportDocx(editor.getJSON(), title);
      downloadBlob(blob, `${safeFileName(title)}.docx`);
    } finally {
      setExporting(false);
    }
  }, [editor, title]);

  const handleExportJson = useCallback(() => {
    const data = JSON.stringify(editor.getJSON(), null, 2);
    downloadBlob(new Blob([data], { type: 'application/json' }), `${safeFileName(title)}.json`);
  }, [editor, title]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      return true;
    } catch {
      return false;
    }
  }, []);

  const openCommentCount = comments.openCount;
  const estimatedPages = estimatePageCount(stats.words);

  return (
    <div className="cw-app flex h-screen flex-col bg-slate-100 text-slate-900">
      <Header
        documentId={documentId}
        title={title}
        onTitleChange={setTitle}
        onOpenDashboard={navigateToDashboard}
        connectionStatus={connectionStatus}
        saveStatus={saveStatus}
        users={users}
        aiOpen={aiOpen}
        onToggleAi={toggleAi}
        commentsOpen={commentsOpen}
        commentCount={openCommentCount}
        onToggleComments={toggleComments}
        canEdit={canEdit}
        onOpenShare={() => setShareOpen(true)}
      />

      <DocumentMenuBar
        editor={editor}
        canEdit={canEdit}
        aiOpen={aiOpen}
        aiSuggestionsEnabled={aiSuggestionsEnabled}
        onToggleAiSuggestions={() => setAiSuggestionsEnabled((value) => !value)}
        voiceOpen={voiceOpen}
        onToggleVoice={toggleVoice}
        commentsOpen={commentsOpen}
        commentCount={openCommentCount}
        mode={view.preferences.mode}
        pageSize={view.preferences.pageSize}
        outlineOpen={view.preferences.showOutline}
        rulerVisible={view.preferences.showRuler}
        exporting={exporting}
        onNewDocument={handleNewDocument}
        onOpenDashboard={navigateToDashboard}
        onOpenShare={() => setShareOpen(true)}
        onToggleComments={toggleComments}
        onToggleAi={toggleAi}
        onToggleOutline={view.toggleOutline}
        onToggleRuler={view.toggleRuler}
        onModeChange={view.setMode}
        onPageSizeChange={view.setPageSize}
        onExportDocx={handleExportDocx}
        onExportJson={handleExportJson}
        onPrint={handlePrint}
        onCopyLink={handleCopyLink}
        onAddComment={addCommentFromSelection}
      />

      {canEdit && <FormatToolbar editor={editor} />}

      {connectionStatus === 'disconnected' && (
        <div className="cw-offline-banner flex items-center gap-2 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5" />
          You are offline. Edits are stored locally and will sync automatically when you reconnect.
        </div>
      )}

      {!canEdit && (
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
          You have {role === 'view' ? 'view-only' : 'comment'} access to this document.
        </div>
      )}

      {actionError && (
        <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
          <AlertTriangle className="h-3.5 w-3.5 flex-none" />
          <span className="min-w-0 flex-1 truncate">{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="rounded px-1.5 py-0.5 font-medium hover:bg-rose-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="cw-body flex min-h-0 flex-1">
        {view.preferences.showOutline && (
          <DocumentOutline editor={editor} onClose={() => view.setShowOutline(false)} />
        )}

        <DocumentCanvas
          editor={editor}
          mode={view.preferences.mode}
          pageSize={view.preferences.pageSize}
          showRuler={view.preferences.showRuler}
          reserveRight={commentRailVisible ? 348 : 0}
        >
          <EditorContent editor={editor} />
        </DocumentCanvas>

        {commentsOpen && !wideEnoughForRail && (
          <CommentsPanel
            comments={comments}
            editor={editor}
            canComment={canComment}
            currentUserId={userId}
            isOwner={isOwner}
            activeId={activeCommentId}
            onActivate={setActiveCommentId}
            onClose={() => setCommentsOpen(false)}
            draftAnchor={draftAnchor}
            onSubmitDraft={submitDraft}
            onCancelDraft={cancelDraft}
          />
        )}

        {aiOpen && canEdit && (
          <AiPanel
            key={aiPanelKey}
            apiUrl={apiUrl}
            editor={editor}
            initialInstruction={aiInitialInstruction}
            onClose={() => setAiOpen(false)}
          />
        )}
      </div>

      {commentRailVisible && (
        <CommentMargin
          comments={comments}
          editor={editor}
          canComment={canComment}
          currentUserId={userId}
          isOwner={isOwner}
          activeId={activeCommentId}
          onActivate={setActiveCommentId}
          onClose={() => {
            setCommentsOpen(false);
            setDraftAnchor(null);
          }}
          draftAnchor={draftAnchor}
          onSubmitDraft={submitDraft}
          onCancelDraft={cancelDraft}
        />
      )}

      <SelectionBubbleMenu
        editor={editor}
        canEdit={canEdit}
        canComment={canComment}
        onAddComment={addCommentFromSelection}
        onAskAi={askAiFromSelection}
        onQuickAction={startQuickAction}
      />

      {editor && aiSuggestions.activeSuggestion && (
        <AiSuggestionPopover
          editor={editor}
          suggestion={aiSuggestions.activeSuggestion}
          onAccept={aiSuggestions.accept}
          onDismiss={aiSuggestions.dismiss}
        />
      )}

      {editor && quickAction && (
        <AiQuickActionPopover
          editor={editor}
          apiUrl={apiUrl}
          action={quickAction.action}
          target={quickAction.target}
          onClose={() => setQuickAction(null)}
        />
      )}

      {editor && voiceOpen && canEdit && (
        <VoiceAssistant
          editor={editor}
          apiUrl={apiUrl}
          onClose={() => setVoiceOpen(false)}
          onRunCommand={runVoiceCommand}
        />
      )}

      {shareOpen && (
        <ShareDialog
          apiUrl={apiUrl}
          token={token}
          documentId={documentId}
          role={role}
          onClose={() => setShareOpen(false)}
        />
      )}

      <footer className="flex items-center justify-between border-t border-slate-200 bg-white px-3 py-1 text-xs text-slate-500">
        <span>
          {stats.words} words · {stats.characters} characters
          {view.preferences.mode === 'page' && (
            <> · ~{estimatedPages} {estimatedPages === 1 ? 'page' : 'pages'}</>
          )}
        </span>
        <span className="hidden items-center gap-2 sm:inline-flex">
          {canEdit && aiSuggestionsEnabled && (
            <span
              className="text-indigo-600"
              title={aiSuggestions.error ?? 'Live AI grammar and style suggestions'}
            >
              {aiGhost.ghostText
                ? 'Tab to accept AI completion · Esc to dismiss'
                : aiSuggestions.loading
                  ? 'AI checking…'
                  : aiSuggestions.error
                    ? 'AI suggestions unavailable'
                    : aiSuggestions.suggestions.length > 0
                      ? `${aiSuggestions.suggestions.length} AI suggestion${aiSuggestions.suggestions.length === 1 ? '' : 's'}`
                      : 'AI grammar: clean'}
            </span>
          )}
          Editing as{' '}
          <button
            type="button"
            onClick={navigateToProfile}
            title="Profile and change password"
            className="font-medium text-slate-600 underline-offset-2 hover:text-indigo-600 hover:underline"
          >
            {user.name}
          </button>{' '}
          · document #{documentId}
        </span>
      </footer>
    </div>
  );
}
