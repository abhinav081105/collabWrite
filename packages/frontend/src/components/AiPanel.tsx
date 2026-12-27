import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Editor } from '@tiptap/core';
import { AlertTriangle, ChevronDown, Loader2, Replace, Send, Sparkles, Square, Trash2, X } from 'lucide-react';
import type { AiChatRole } from '@collabwrite/shared';
import { streamAi } from '../lib/ai';
import { buildSystemPrompt } from '../lib/aiPrompts';
import { markdownToContent, markdownToHtml } from '../lib/markdown';
import { listTemplates, subscribeTemplates, templateOutline } from '../lib/templates';
import {
  applyProposal,
  captureTarget,
  fingerprintDocument,
  isProposalStale,
  type ProposalMode,
  type ProposalTarget,
} from '../lib/proposal';

const ROLE_OPTIONS: Array<{ value: AiChatRole; label: string }> = [
  { value: 'writing', label: 'Writing' },
  { value: 'quick-edit', label: 'Quick edit' },
  { value: 'research', label: 'Research' },
  { value: 'note', label: 'Notes' },
];

const MAX_CONTEXT_CHARS = 4000;

function buildMessages(instruction: string, context: string, role: AiChatRole, styleGuide?: string) {
  const contextSection =
    context.trim().length > 0 ? `\n\nDocument context:\n${context.slice(0, MAX_CONTEXT_CHARS)}` : '';
  const roleHint = role === 'writing' ? null : `Role: ${role}.`;
  const styleSection =
    styleGuide && styleGuide.trim().length > 0
      ? `Template outline/style guide — follow this structure and tone:\n${styleGuide.trim()}`
      : null;
  const userContent = [instruction, roleHint, styleSection, contextSection.trim()].filter(Boolean).join('\n\n');
  return [
    { role: 'system' as const, content: buildSystemPrompt() },
    { role: 'user' as const, content: userContent },
  ];
}

type Status = 'idle' | 'streaming' | 'done' | 'error';

export interface AiPanelProps {
  apiUrl: string;
  editor: Editor;
  onClose: () => void;
  initialInstruction?: string;
}

export function AiPanel({ apiUrl, editor, onClose, initialInstruction = '' }: AiPanelProps) {
  const [instruction, setInstruction] = useState(initialInstruction);
  const [role, setRole] = useState<AiChatRole>('writing');
  const [templateId, setTemplateId] = useState('');
  const templates = useSyncExternalStore(subscribeTemplates, listTemplates, listTemplates);
  const selectedTemplate = useMemo(
    () => templates.find((template) => template.id === templateId) ?? null,
    [templates, templateId],
  );
  const [output, setOutput] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [showReasoning, setShowReasoning] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const [target, setTarget] = useState<ProposalTarget | null>(null);
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [staleWarning, setStaleWarning] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  const documentContext = useCallback((): string => {
    const { from, to } = editor.state.selection;
    if (from !== to) return editor.state.doc.textBetween(from, to, '\n');
    return editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n');
  }, [editor]);

  const resetProposal = useCallback(() => {
    setOutput('');
    setReasoning('');
    setError(null);
    setErrorCode(null);
    setModel(null);
    setFallback(false);
    setTarget(null);
    setFingerprint(null);
    setStaleWarning(false);
    setStatus('idle');
  }, []);

  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setStatus('idle');
  }, []);

  const run = useCallback(async () => {
    const trimmed = instruction.trim();
    if (!trimmed) return;

    const mode: ProposalMode = editor.state.selection.empty ? 'insert' : 'replace';
    setOutput('');
    setReasoning('');
    setError(null);
    setErrorCode(null);
    setModel(null);
    setFallback(false);
    setTarget(captureTarget(editor, mode));
    setFingerprint(null);
    setStaleWarning(false);
    setStatus('streaming');

    const controller = new AbortController();
    controllerRef.current = controller;
    let settled = false;

    try {
      await streamAi({
        apiUrl,
        role,
        messages: buildMessages(
          trimmed,
          documentContext(),
          role,
          selectedTemplate ? templateOutline(selectedTemplate.content) : undefined,
        ),
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === 'delta') setOutput((previous) => previous + event.text);
          else if (event.type === 'reasoning') setReasoning((previous) => previous + event.text);
          else if (event.type === 'done') {
            settled = true;
            setOutput(event.text);
            setModel(event.model);
            setFallback(event.fallback ?? false);
            setFingerprint(fingerprintDocument(editor));
            setStatus('done');
          } else if (event.type === 'error') {
            settled = true;
            setError(event.message);
            setErrorCode(event.code ?? 'unknown');
            setStatus('error');
          }
        },
      });
      if (!settled && !controller.signal.aborted) {
        setError('The response ended before completion. Nothing was applied.');
        setErrorCode('stream_interrupted');
        setStatus('error');
      }
    } catch (streamError) {
      if ((streamError as Error).name === 'AbortError') return;
      setError(streamError instanceof Error ? streamError.message : 'AI request failed');
      setStatus('error');
    } finally {
      controllerRef.current = null;
    }
  }, [apiUrl, role, instruction, documentContext, editor, selectedTemplate]);

  const streaming = status === 'streaming';
  const finalized = status === 'done' && output.trim().length > 0;

  const previewHtml = useMemo(() => {
    if (output.trim().length === 0) return null;
    try {
      return markdownToHtml(editor.schema, output);
    } catch {
      return null;
    }
  }, [editor, output]);

  const handleApply = useCallback(
    (mode: ProposalMode) => {
      if (!finalized || !target) return;
      let content;
      try {
        content = markdownToContent(editor.schema, output);
      } catch {
        setError('The generated content could not be converted to formatted text.');
        setErrorCode('unknown');
        setStatus('error');
        return;
      }
      if (content.length === 0) return;

      const effective: ProposalTarget =
        mode === 'insert'
          ? { mode: 'insert', from: target.from, to: target.from, capturedText: '', wholeDocument: false }
          : target;

      if (fingerprint && !staleWarning && isProposalStale(editor, effective, fingerprint)) {
        setStaleWarning(true);
        return;
      }

      applyProposal(editor, content, effective);
      resetProposal();
    },
    [editor, finalized, target, output, fingerprint, staleWarning, resetProposal],
  );

  const wholeDocumentReplace = target?.wholeDocument === true;

  return (
    <aside className="flex h-full w-full flex-col border-l border-slate-200 bg-slate-50 md:w-96">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <Sparkles className="h-4 w-4 text-indigo-500" />
          AI assistant
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI assistant"
          className="rounded p-1 text-slate-400 hover:bg-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          Model
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as AiChatRole)}
            className="h-9 rounded border border-slate-300 bg-white px-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {templates.length > 0 && (
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Template style (optional)
            <select
              value={templateId}
              onChange={(event) => setTemplateId(event.target.value)}
              className="h-9 rounded border border-slate-300 bg-white px-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">None</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          Instruction
          <textarea
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            placeholder="e.g. Summarise the selected text, or continue writing in the same tone…"
            rows={3}
            className="resize-none rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </label>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={streaming || instruction.trim().length === 0}
            onClick={() => void run()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {streaming ? 'Generating…' : status === 'error' ? 'Retry' : 'Generate'}
          </button>
          {streaming && (
            <button
              type="button"
              onClick={stop}
              className="inline-flex items-center justify-center gap-2 rounded border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Square className="h-4 w-4" /> Stop
            </button>
          )}
        </div>

        {reasoning.length > 0 && (
          <div className="rounded border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setShowReasoning((value) => !value)}
              className="flex w-full items-center justify-between px-2 py-1.5 text-xs font-medium text-slate-500"
            >
              Reasoning
              <ChevronDown className={`h-4 w-4 transition-transform ${showReasoning ? 'rotate-180' : ''}`} />
            </button>
            {showReasoning && (
              <p className="max-h-48 overflow-y-auto whitespace-pre-wrap border-t border-slate-100 px-2 py-2 text-xs italic text-slate-500">
                {reasoning}
              </p>
            )}
          </div>
        )}

        {error && (
          <div className="rounded border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs text-rose-700">
            <p>{error}</p>
            {errorCode === 'stream_interrupted' && (
              <p className="mt-1 text-rose-600">
                Partial output was kept for reference but cannot be applied. Retry to start a fresh
                request — the provider is not switched mid-stream.
              </p>
            )}
          </div>
        )}

        {(output.length > 0 || streaming) && (
          <div className="rounded border border-slate-200 bg-white p-3">
            <p className="mb-2 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-400">
              <span>{finalized ? 'Proposal' : 'Provisional preview'}</span>
              {model && (
                <span className="normal-case text-slate-400" title={fallback ? 'Fallback model' : 'Model'}>
                  {model}
                  {fallback ? ' (fallback)' : ''}
                </span>
              )}
            </p>
            {previewHtml !== null ? (
              <div
                className="cw-content cw-ai-preview max-h-[40vh] overflow-y-auto text-sm text-slate-800"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : (
              <div className="max-h-[40vh] overflow-y-auto whitespace-pre-wrap text-sm text-slate-800">
                {output}
              </div>
            )}
            {streaming && <span className="ml-0.5 inline-block h-4 w-1 animate-pulse bg-indigo-500 align-middle" />}
          </div>
        )}

        {wholeDocumentReplace && (
          <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
            <span>
              This proposal will replace the <strong>entire document</strong>. Review it carefully before
              applying.
            </span>
          </div>
        )}

        {staleWarning && (
          <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
            <span>
              The document changed while this proposal was open. Click again to apply it anyway, or
              generate a new proposal.
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-slate-200 bg-white p-3">
        <button
          type="button"
          disabled={!finalized}
          onClick={() => handleApply('insert')}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Sparkles className="h-4 w-4" /> Insert
        </button>
        <button
          type="button"
          disabled={!finalized}
          onClick={() => handleApply('replace')}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Replace className="h-4 w-4" /> {staleWarning ? 'Apply anyway' : 'Replace selection'}
        </button>
        <button
          type="button"
          disabled={output.length === 0 && reasoning.length === 0}
          onClick={resetProposal}
          aria-label="Discard proposal"
          className="rounded p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
