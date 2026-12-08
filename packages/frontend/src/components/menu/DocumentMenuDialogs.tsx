import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import { Check, FileText, Hash, Image as ImageIcon, Info, Trash2, X } from 'lucide-react';
import { PAGE_SIZES, estimatePageCount } from '../../lib/pageLayout';
import { computeTextStats } from '../../lib/textStats';
import type { PageSize, ViewMode } from '../../lib/viewPreferences';

export interface DialogShellProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  widthClass?: string;
}

export function DialogShell({
  title,
  onClose,
  children,
  footer,
  widthClass = 'max-w-md',
}: DialogShellProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-[85vh] w-full ${widthClass} flex-col overflow-hidden rounded-xl bg-white shadow-xl`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rounded p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold text-slate-800">{value}</dd>
    </div>
  );
}

export function WordCountDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const stats = computeTextStats(editor.getText());
  const pages = estimatePageCount(stats.words);

  return (
    <DialogShell
      title="Word count"
      onClose={onClose}
      widthClass="max-w-sm"
      footer={
        <p className="text-xs text-slate-400">
          Page count assumes about 500 words per page. Reading time assumes 200 words per minute.
        </p>
      }
    >
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Words" value={stats.words.toLocaleString()} />
        <Stat label="Pages (est.)" value={String(pages)} />
        <Stat label="Characters" value={stats.characters.toLocaleString()} />
        <Stat label="No spaces" value={stats.charactersNoSpaces.toLocaleString()} />
        <Stat
          label="Reading time"
          value={stats.readingMinutes === 0 ? '—' : `${stats.readingMinutes} min`}
        />
        <Stat label="Characters / word" value={stats.words === 0 ? '—' : (stats.characters / stats.words).toFixed(1)} />
      </dl>
    </DialogShell>
  );
}

export function LinkDialog({
  editor,
  onClose,
}: {
  editor: Editor;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(() => (editor.getAttributes('link').href as string | undefined) ?? '');

  const apply = () => {
    const value = url.trim();
    const chain = editor.chain().focus().extendMarkRange('link');
    if (value) chain.setLink({ href: value }).run();
    else chain.unsetLink().run();
    onClose();
  };

  const remove = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onClose();
  };

  return (
    <DialogShell
      title="Insert link"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={remove}
            className="inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-rose-600"
          >
            <Trash2 className="h-4 w-4" /> Remove link
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={apply}
              className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
            >
              <Check className="h-4 w-4" /> Apply
            </button>
          </div>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <label htmlFor="cw-menu-link" className="text-xs font-medium text-slate-600">
          Link URL
        </label>
        <input
          id="cw-menu-link"
          autoFocus
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://example.com"
          className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
        />
        <p className="mt-2 text-xs text-slate-400">
          Link to a web page, or another document by its ID (e.g. <code>?doc=doc-123</code>).
        </p>
      </form>
    </DialogShell>
  );
}

export function ImageDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const insert = (src: string, alt?: string) => {
    const value = src.trim();
    if (!value) {
      setError('Add an image URL or choose a file first.');
      return;
    }
    editor.chain().focus().setImage({ src: value, alt }).run();
    onClose();
  };

  const insertFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') insert(reader.result, file.name);
      else setError('That file could not be read.');
    };
    reader.onerror = () => setError('That file could not be read.');
    reader.readAsDataURL(file);
  };

  return (
    <DialogShell title="Insert image" onClose={onClose} widthClass="max-w-md">
      <label htmlFor="cw-menu-image" className="text-xs font-medium text-slate-600">
        Image URL
      </label>
      <input
        id="cw-menu-image"
        autoFocus
        value={url}
        onChange={(event) => {
          setUrl(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            insert(url);
          }
        }}
        placeholder="https://example.com/image.png"
        className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
      />

      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
        >
          <ImageIcon className="h-4 w-4" /> Upload file
        </button>
        <button
          type="button"
          onClick={() => insert(url)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Insert
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) insertFile(file);
          event.target.value = '';
        }}
      />
    </DialogShell>
  );
}

const SHORTCUTS: Array<{ keys: string; description: string }> = [
  { keys: 'Ctrl / ⌘ + B', description: 'Bold' },
  { keys: 'Ctrl / ⌘ + I', description: 'Italic' },
  { keys: 'Ctrl / ⌘ + U', description: 'Underline' },
  { keys: 'Ctrl / ⌘ + Shift + S', description: 'Strikethrough' },
  { keys: 'Ctrl / ⌘ + E', description: 'Inline code' },
  { keys: 'Ctrl / ⌘ + K', description: 'Insert link' },
  { keys: 'Ctrl / ⌘ + Z', description: 'Undo' },
  { keys: 'Ctrl / ⌘ + Shift + Z', description: 'Redo' },
  { keys: 'Ctrl / ⌘ + Shift + 7', description: 'Numbered list' },
  { keys: 'Ctrl / ⌘ + Shift + 8', description: 'Bulleted list' },
  { keys: 'Ctrl / ⌘ + Shift + L / E / R / J', description: 'Align text' },
  { keys: 'Ctrl / ⌘ + [  /  ]', description: 'Decrease / increase indent' },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <DialogShell title="Keyboard shortcuts" onClose={onClose} widthClass="max-w-lg">
      <dl className="divide-y divide-slate-100">
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.keys} className="flex items-center justify-between gap-4 py-2">
            <dt className="text-sm text-slate-600">{shortcut.description}</dt>
            <dd>
              <kbd className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                {shortcut.keys}
              </kbd>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-slate-400">
        Select text to open the formatting bubble menu. Changes sync automatically — there is no
        manual save.
      </p>
    </DialogShell>
  );
}

export function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <DialogShell title="About CollabWrite" onClose={onClose} widthClass="max-w-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <FileText className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-semibold text-slate-800">CollabWrite</p>
          <p className="text-xs text-slate-400">Privacy-first collaborative documents</p>
        </div>
      </div>
      <p className="mt-4 text-sm leading-relaxed text-slate-600">
        A self-hostable editor built with Tiptap, ProseMirror, Yjs and Hocuspocus. Documents are
        stored on your own server, and the optional AI assistant only proposes changes — nothing is
        applied without your approval.
      </p>
      <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
        <Info className="h-3.5 w-3.5" /> No tracking, no third-party analytics.
      </div>
    </DialogShell>
  );
}

export function PageSetupDialog({
  mode,
  pageSize,
  onModeChange,
  onPageSizeChange,
  onClose,
}: {
  mode: ViewMode;
  pageSize: PageSize;
  onModeChange: (mode: ViewMode) => void;
  onPageSizeChange: (pageSize: PageSize) => void;
  onClose: () => void;
}) {
  return (
    <DialogShell
      title="Page setup"
      onClose={onClose}
      widthClass="max-w-md"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
          >
            Done
          </button>
        </div>
      }
    >
      <fieldset>
        <legend className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Layout
        </legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(
            [
              { value: 'page', label: 'Pages', detail: 'Paper sheets with margins' },
              { value: 'pageless', label: 'Pageless', detail: 'One continuous canvas' },
            ] as Array<{ value: ViewMode; label: string; detail: string }>
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => onModeChange(option.value)}
              aria-pressed={mode === option.value}
              className={[
                'rounded-lg border px-3 py-2 text-left transition-colors',
                mode === option.value
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
              ].join(' ')}
            >
              <span className="block text-sm font-medium">{option.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{option.detail}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-5">
        <legend className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Paper size
        </legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(Object.keys(PAGE_SIZES) as PageSize[]).map((size) => {
            const dimensions = PAGE_SIZES[size];
            return (
              <button
                key={size}
                type="button"
                disabled={mode !== 'page'}
                onClick={() => onPageSizeChange(size)}
                aria-pressed={pageSize === size}
                className={[
                  'rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                  pageSize === size
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                ].join(' ')}
              >
                <span className="block text-sm font-medium">{dimensions.label}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{dimensions.detail}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
        <p className="flex items-center gap-1.5 font-medium text-slate-600">
          <Hash className="h-3.5 w-3.5" /> Margins
        </p>
        <p className="mt-1">Standard — 1 inch (2.54 cm) on every side.</p>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        Paper size only affects the on-screen page and printing. Document content is unchanged.
      </p>
    </DialogShell>
  );
}
