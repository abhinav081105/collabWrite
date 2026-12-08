import { useRef, useState, useSyncExternalStore } from 'react';
import { FileUp, FileText, Loader2, Trash2, X } from 'lucide-react';
import { getStaticEditorSchema } from '../editor/extensions';
import {
  listTemplates,
  parseTemplateFile,
  removeTemplate,
  saveTemplate,
  subscribeTemplates,
  TemplateError,
  type PendingTemplate,
} from '../lib/templates';

export interface TemplateLibraryProps {
  onClose: () => void;
  onUse: (template: PendingTemplate) => void;
}

export function TemplateLibrary({ onClose, onUse }: TemplateLibraryProps) {
  const templates = useSyncExternalStore(subscribeTemplates, listTemplates, listTemplates);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const parsed = await parseTemplateFile(file, getStaticEditorSchema());
      if (parsed.content.length === 0) {
        setError('That template appears to be empty.');
        return;
      }
      saveTemplate(parsed);
    } catch (uploadError) {
      setError(uploadError instanceof TemplateError ? uploadError.message : 'Could not read that file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800">Templates</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close templates"
            className="rounded p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto p-4">
          <p className="text-xs text-slate-500">
            Upload a template (Markdown, text, HTML, JSON, or DOCX) to start a document from it, or to guide the AI
            assistant’s style.
          </p>

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          )}

          <input
            ref={inputRef}
            type="file"
            accept=".md,.markdown,.txt,.text,.html,.htm,.json,.docx"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            Upload template
          </button>

          {templates.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-400">
              No templates yet.
            </p>
          ) : (
            <ul className="space-y-1">
              {templates.map((template) => (
                <li
                  key={template.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="h-4 w-4 flex-none text-indigo-500" />
                    <span className="truncate text-sm font-medium text-slate-800">{template.name}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onUse({ name: template.name, content: template.content })}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      Use
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTemplate(template.id)}
                      aria-label={`Delete ${template.name}`}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
