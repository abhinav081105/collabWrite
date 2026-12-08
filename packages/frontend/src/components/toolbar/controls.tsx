import { useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import {
  CalendarDays,
  ChevronDown,
  Eraser,
  Highlighter,
  Image as ImageIcon,
  Link as LinkIcon,
  Minus,
  Scissors,
  Table as TableIcon,
} from 'lucide-react';
import { Dropdown, MenuItem, ToolbarButton, ToolbarSelect } from '../ui/ToolbarPrimitives';

export interface FontOption {
  value: string;
  label: string;
}

export const FONT_FAMILIES: FontOption[] = [
  { value: '', label: 'Default' },
  { value: 'Arial, Helvetica, sans-serif', label: 'Arial' },
  { value: 'Calibri, sans-serif', label: 'Calibri' },
  { value: "'Times New Roman', Times, serif", label: 'Times New Roman' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: 'Verdana, Geneva, sans-serif', label: 'Verdana' },
  { value: 'Inter, sans-serif', label: 'Inter' },
];

export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 54, 60, 72];

export const LINE_HEIGHTS: FontOption[] = [
  { value: '1', label: 'Single (1.0)' },
  { value: '1.15', label: '1.15' },
  { value: '1.5', label: '1.5' },
  { value: '2', label: 'Double (2.0)' },
];

export const PARAGRAPH_SPACINGS: FontOption[] = [
  { value: 'none', label: 'None' },
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];

export const STYLE_OPTIONS: FontOption[] = [
  { value: 'normal', label: 'Normal text' },
  { value: 'title', label: 'Title' },
  { value: 'subtitle', label: 'Subtitle' },
  { value: 'h1', label: 'Heading 1' },
  { value: 'h2', label: 'Heading 2' },
  { value: 'h3', label: 'Heading 3' },
];

const TEXT_COLORS = [
  '#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff',
  '#980000', '#ff0000', '#ff9900', '#ffff00', '#00ff00', '#00ffff',
  '#4a86e8', '#0000ff', '#9900ff', '#ff00ff',
];

const HIGHLIGHT_COLORS = [
  '#ffff00', '#00ff00', '#00ffff', '#ff00ff', '#ff0000', '#0000ff',
  '#fce5cd', '#d9ead3', '#cfe2f3', '#f4cccc',
];

export function currentFontSize(editor: Editor): number | null {
  const raw = editor.getAttributes('textStyle').fontSize as string | undefined;
  if (!raw) return null;
  const parsed = Number.parseFloat(raw);
  return Number.isNaN(parsed) ? null : Math.round(parsed);
}

export function applyParagraphStyle(editor: Editor, style: string): void {
  const chain = editor.chain().focus();
  switch (style) {
    case 'title':
      chain.setDocumentTitle().run();
      break;
    case 'subtitle':
      chain.setSubtitle().run();
      break;
    case 'h1':
      chain.setHeading({ level: 1 }).run();
      break;
    case 'h2':
      chain.setHeading({ level: 2 }).run();
      break;
    case 'h3':
      chain.setHeading({ level: 3 }).run();
      break;
    default:
      chain.setParagraph().run();
  }
}

export function changeFontSize(editor: Editor, delta: number): void {
  const current = currentFontSize(editor) ?? 16;
  const next = Math.min(72, Math.max(8, current + delta));
  editor.chain().focus().setFontSize(`${next}px`).run();
}

export function setFontSize(editor: Editor, size: number): void {
  editor.chain().focus().setFontSize(`${size}px`).run();
}

interface ColorControlProps {
  label: string;
  value: string;
  colors: string[];
  icon: ReactNode;
  onApply: (color: string) => void;
  onClear: () => void;
}

export function ColorControl({ label, value, colors, icon, onApply, onClear }: ColorControlProps) {
  return (
    <Dropdown
      label={label}
      widthClass="w-56"
      trigger={
        <span className="flex flex-col items-center">
          {icon}
          <span
            className="mt-0.5 block h-1 w-5 rounded-full border border-slate-300"
            style={{ backgroundColor: value || 'transparent' }}
          />
        </span>
      }
    >
      {(close) => (
        <div className="flex flex-col gap-2 p-1">
          <div className="grid grid-cols-8 gap-1">
            {colors.map((color) => (
              <button
                key={color}
                type="button"
                title={color}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onApply(color);
                  close();
                }}
                className="h-5 w-5 rounded border border-slate-300"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 border-t border-slate-100 pt-2">
            <input
              type="color"
              aria-label={`${label} custom color`}
              defaultValue={value || '#000000'}
              onChange={(event) => onApply(event.target.value)}
              className="h-7 w-10 cursor-pointer rounded border border-slate-300 bg-white"
            />
            <MenuItem
              onSelect={() => {
                onClear();
                close();
              }}
            >
              Remove
            </MenuItem>
          </div>
        </div>
      )}
    </Dropdown>
  );
}

export function TextColorControl({ editor, value }: { editor: Editor; value: string }) {
  return (
    <ColorControl
      label="Text color"
      value={value}
      colors={TEXT_COLORS}
      icon={<span className="text-sm font-semibold leading-none">A</span>}
      onApply={(color) => editor.chain().focus().setColor(color).run()}
      onClear={() => editor.chain().focus().unsetColor().run()}
    />
  );
}

export function HighlightControl({ editor, value }: { editor: Editor; value: string }) {
  return (
    <ColorControl
      label="Highlight color"
      value={value}
      colors={HIGHLIGHT_COLORS}
      icon={<Highlighter className="h-4 w-4" />}
      onApply={(color) => editor.chain().focus().toggleHighlight({ color }).run()}
      onClear={() => editor.chain().focus().unsetHighlight().run()}
    />
  );
}

export function FontSizeControl({ editor, value }: { editor: Editor; value: string }) {
  const current = currentFontSize(editor);
  const [custom, setCustom] = useState('');

  return (
    <div className="flex items-center">
      <Dropdown
        label="Font size"
        widthClass="w-40"
        trigger={
          <span className="flex min-w-[2.75rem] items-center justify-center gap-1 px-1 text-sm">
            {current ?? 'Auto'}
            <ChevronDown className="h-3.5 w-3.5 opacity-60" />
          </span>
        }
      >
        {(close) => (
          <div>
            <div className="max-h-60 overflow-y-auto">
              {FONT_SIZES.map((size) => (
                <MenuItem
                  key={size}
                  active={size === current}
                  onSelect={() => {
                    setFontSize(editor, size);
                    close();
                  }}
                >
                  {size}
                </MenuItem>
              ))}
            </div>
            <form
              className="mt-1 flex items-center gap-1 border-t border-slate-100 pt-2"
              onSubmit={(event) => {
                event.preventDefault();
                const parsed = Number.parseInt(custom, 10);
                if (!Number.isNaN(parsed)) setFontSize(editor, Math.min(72, Math.max(8, parsed)));
                close();
              }}
            >
              <input
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                placeholder="Custom"
                inputMode="numeric"
                className="h-7 w-20 rounded border border-slate-300 px-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                onMouseDown={(event) => event.preventDefault()}
                className="h-7 rounded bg-slate-800 px-2 text-xs font-medium text-white"
              >
                Set
              </button>
            </form>
          </div>
        )}
      </Dropdown>
      <div className="ml-0.5 flex flex-col">
        <button
          type="button"
          title="Decrease font size (Ctrl+Shift+,)"
          aria-label="Decrease font size"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => changeFontSize(editor, -1)}
          className="flex h-4 w-5 items-center justify-center rounded text-slate-600 hover:bg-slate-100"
        >
          <ChevronDown className="h-3 w-3 rotate-180" />
        </button>
        <button
          type="button"
          title="Increase font size (Ctrl+Shift+.)"
          aria-label="Increase font size"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => changeFontSize(editor, 1)}
          className="flex h-4 w-5 items-center justify-center rounded text-slate-600 hover:bg-slate-100"
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>
      <span className="sr-only">{value}</span>
    </div>
  );
}

export function FontFamilyControl({ editor, value }: { editor: Editor; value: string }) {
  const display = FONT_FAMILIES.find((option) => option.value === value);
  return (
    <Dropdown
      label="Font family"
      widthClass="w-48"
      trigger={
        <span className="flex min-w-[7rem] items-center justify-between gap-1 px-1 text-sm">
          <span className="truncate">{display?.label ?? 'Custom'}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </span>
      }
    >
      {(close) => (
        <div>
          {FONT_FAMILIES.map((option) => (
            <MenuItem
              key={option.label}
              active={option.value === value}
              onSelect={() => {
                const chain = editor.chain().focus();
                if (option.value) chain.setFontFamily(option.value).run();
                else chain.unsetFontFamily().run();
                close();
              }}
            >
              <span style={{ fontFamily: option.value || undefined }}>{option.label}</span>
            </MenuItem>
          ))}
        </div>
      )}
    </Dropdown>
  );
}

export function LineHeightControl({ editor, value }: { editor: Editor; value: string }) {
  return (
    <ToolbarSelect
      label="Line spacing"
      value={value}
      displayValue={`Spacing ${value}`}
      options={LINE_HEIGHTS}
      widthClass="w-40"
      onChange={(next) => editor.chain().focus().setLineHeight(next).run()}
    />
  );
}

export function ParagraphSpacingControl({ editor, value }: { editor: Editor; value: string }) {
  return (
    <ToolbarSelect
      label="Paragraph spacing"
      value={value}
      displayValue="Paragraph spacing"
      options={PARAGRAPH_SPACINGS}
      widthClass="w-44"
      onChange={(next) =>
        editor.chain().focus().setParagraphSpacing(next as 'none' | 'small' | 'medium' | 'large').run()
      }
    />
  );
}

export function LinkControl({ editor, value, hasSelection }: { editor: Editor; value: string; hasSelection: boolean }) {
  const [href, setHref] = useState(value);
  return (
    <Dropdown
      label="Insert link"
      widthClass="w-72"
      trigger={<LinkIcon className="h-4 w-4" />}
    >
      {(close) => (
        <form
          className="flex flex-col gap-2 p-1"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = href.trim();
            if (!trimmed) editor.chain().focus().extendMarkRange('link').unsetLink().run();
            else editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
            close();
          }}
        >
          <label className="text-xs font-medium text-slate-600" htmlFor="cw-link-input">
            Link URL
          </label>
          <input
            id="cw-link-input"
            value={href}
            onChange={(event) => setHref(event.target.value)}
            placeholder="https://example.com"
            autoFocus
            className="h-8 rounded border border-slate-300 px-2 text-sm focus:border-slate-500 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              {hasSelection ? 'Applies to selection' : 'Applies to typing'}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  editor.chain().focus().extendMarkRange('link').unsetLink().run();
                  close();
                }}
                className="h-8 rounded border border-slate-300 px-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                Remove
              </button>
              <button
                type="submit"
                onMouseDown={(event) => event.preventDefault()}
                className="h-8 rounded bg-slate-800 px-3 text-sm font-medium text-white hover:bg-slate-700"
              >
                Apply
              </button>
            </div>
          </div>
        </form>
      )}
    </Dropdown>
  );
}

export function ImageControl({ editor }: { editor: Editor }) {
  const [src, setSrc] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const insertDataUrl = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run();
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <Dropdown label="Insert image" widthClass="w-72" trigger={<ImageIcon className="h-4 w-4" />}>
      {(close) => (
        <div className="flex flex-col gap-2 p-1">
          <label className="text-xs font-medium text-slate-600" htmlFor="cw-image-url">
            Image URL
          </label>
          <input
            id="cw-image-url"
            value={src}
            onChange={(event) => setSrc(event.target.value)}
            placeholder="https://example.com/image.png"
            className="h-8 rounded border border-slate-300 px-2 text-sm focus:border-slate-500 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => fileRef.current?.click()}
              className="h-8 rounded border border-slate-300 px-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              Upload file
            </button>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (src.trim()) editor.chain().focus().setImage({ src: src.trim() }).run();
                close();
              }}
              className="h-8 rounded bg-slate-800 px-3 text-sm font-medium text-white hover:bg-slate-700"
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
              if (file) {
                insertDataUrl(file);
                close();
              }
            }}
          />
        </div>
      )}
    </Dropdown>
  );
}

export interface TableMenuProps {
  editor: Editor;
  inTable: boolean;
  canMergeCells: boolean;
  canSplitCell: boolean;
}

export function TableControl({ editor, inTable, canMergeCells, canSplitCell }: TableMenuProps) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [withHeader, setWithHeader] = useState(true);

  return (
    <Dropdown label="Table" widthClass="w-64" trigger={<TableIcon className="h-4 w-4" />}>
      {(close) => (
        <div className="flex flex-col gap-2 p-1">
          <div className="flex items-end gap-2">
            <label className="flex flex-col text-xs text-slate-600">
              Rows
              <input
                type="number"
                min={1}
                max={20}
                value={rows}
                onChange={(event) => setRows(Number.parseInt(event.target.value, 10) || 1)}
                className="mt-1 h-8 w-16 rounded border border-slate-300 px-2 text-sm"
              />
            </label>
            <label className="flex flex-col text-xs text-slate-600">
              Columns
              <input
                type="number"
                min={1}
                max={20}
                value={cols}
                onChange={(event) => setCols(Number.parseInt(event.target.value, 10) || 1)}
                className="mt-1 h-8 w-16 rounded border border-slate-300 px-2 text-sm"
              />
            </label>
            <label className="flex items-center gap-1 pb-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={withHeader}
                onChange={(event) => setWithHeader(event.target.checked)}
              />
              Header
            </label>
          </div>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              editor
                .chain()
                .focus()
                .insertTable({ rows, cols, withHeaderRow: withHeader })
                .run();
              close();
            }}
            className="h-8 rounded bg-slate-800 text-sm font-medium text-white hover:bg-slate-700"
          >
            Insert table
          </button>

          {inTable && (
            <div className="mt-1 grid grid-cols-2 gap-1 border-t border-slate-100 pt-2">
              <MenuItem onSelect={() => editor.chain().focus().addRowBefore().run()}>Row above</MenuItem>
              <MenuItem onSelect={() => editor.chain().focus().addRowAfter().run()}>Row below</MenuItem>
              <MenuItem onSelect={() => editor.chain().focus().addColumnBefore().run()}>Column left</MenuItem>
              <MenuItem onSelect={() => editor.chain().focus().addColumnAfter().run()}>Column right</MenuItem>
              <MenuItem onSelect={() => editor.chain().focus().deleteRow().run()}>Delete row</MenuItem>
              <MenuItem onSelect={() => editor.chain().focus().deleteColumn().run()}>Delete column</MenuItem>
              <MenuItem disabled={!canMergeCells} onSelect={() => editor.chain().focus().mergeCells().run()}>
                Merge cells
              </MenuItem>
              <MenuItem disabled={!canSplitCell} onSelect={() => editor.chain().focus().splitCell().run()}>
                Split cell
              </MenuItem>
              <MenuItem onSelect={() => editor.chain().focus().toggleHeaderRow().run()}>Toggle header</MenuItem>
              <MenuItem onSelect={() => editor.chain().focus().deleteTable().run()}>Delete table</MenuItem>
            </div>
          )}
        </div>
      )}
    </Dropdown>
  );
}

export function InsertControl({ editor }: { editor: Editor }) {
  return (
    <Dropdown label="Insert" widthClass="w-56" trigger={<span className="px-1 text-sm">Insert</span>}>
      {(close) => (
        <div>
          <MenuItem
            onSelect={() => {
              editor.chain().focus().setHorizontalRule().run();
              close();
            }}
          >
            <Minus className="h-4 w-4" /> Horizontal rule
          </MenuItem>
          <MenuItem
            onSelect={() => {
              editor.chain().focus().setPageBreak().run();
              close();
            }}
          >
            <Scissors className="h-4 w-4" /> Page break
          </MenuItem>
          <MenuItem
            onSelect={() => {
              const date = new Date().toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              });
              editor.chain().focus().insertContent(date).run();
              close();
            }}
          >
            <CalendarDays className="h-4 w-4" /> Date
          </MenuItem>
        </div>
      )}
    </Dropdown>
  );
}

export function ClearFormattingButton({ editor }: { editor: Editor }) {
  return (
    <ToolbarButton
      label="Clear formatting"
      shortcut="Ctrl+\\"
      onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
    >
      <Eraser className="h-4 w-4" />
    </ToolbarButton>
  );
}
