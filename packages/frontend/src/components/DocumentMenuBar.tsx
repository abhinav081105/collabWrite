import { useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CalendarDays,
  Check,
  Download,
  Eraser,
  FileJson,
  FilePlus,
  FolderOpen,
  Hash,
  Highlighter,
  Image as ImageIcon,
  Mic,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Keyboard,
  Link2,
  List,
  ListOrdered,
  Loader2,
  MessageSquare,
  Minus,
  PanelLeft,
  Printer,
  Redo2,
  Ruler,
  Scissors,
  ScrollText,
  Settings2,
  Share2,
  Sparkles,
  Strikethrough,
  Table,
  Type,
  Underline,
  Undo2,
  FileText,
} from 'lucide-react';
import type { PageSize, ViewMode } from '../lib/viewPreferences';
import { useToolbarState } from '../editor/useToolbarState';
import { applyParagraphStyle } from './toolbar/controls';
import { Dropdown, MenuItem, ToolbarButton } from './ui/ToolbarPrimitives';
import {
  AboutDialog,
  ImageDialog,
  LinkDialog,
  PageSetupDialog,
  ShortcutsDialog,
  WordCountDialog,
} from './menu/DocumentMenuDialogs';

const ICON = 'h-4 w-4';
const HIGHLIGHT_COLOR = '#fef08a';

type MenuDialog = null | 'word-count' | 'shortcuts' | 'about' | 'page-setup' | 'link' | 'image';

function MenuTrigger({ label }: { label: string }) {
  return <span className="px-1 text-[13px] font-normal text-slate-700">{label}</span>;
}

function MenuSeparator() {
  return <div className="my-1 h-px bg-slate-100" aria-hidden="true" />;
}

function Shortcut({ children }: { children: ReactNode }) {
  return <span className="ml-auto pl-6 text-[11px] text-slate-400">{children}</span>;
}

function CheckMark() {
  return <Check className="ml-auto h-4 w-4 text-indigo-600" aria-hidden="true" />;
}

export interface DocumentMenuBarProps {
  editor: Editor;
  canEdit: boolean;
  aiEnabled: boolean;
  aiOpen: boolean;
  aiSuggestionsEnabled: boolean;
  voiceOpen: boolean;
  commentsOpen: boolean;
  commentCount: number;
  mode: ViewMode;
  pageSize: PageSize;
  outlineOpen: boolean;
  rulerVisible: boolean;
  exporting: boolean;
  onNewDocument: () => void;
  onOpenDashboard: () => void;
  onOpenShare: () => void;
  onToggleComments: () => void;
  onToggleAi: () => void;
  onToggleAiSuggestions: () => void;
  onToggleVoice: () => void;
  onToggleOutline: () => void;
  onToggleRuler: () => void;
  onModeChange: (mode: ViewMode) => void;
  onPageSizeChange: (pageSize: PageSize) => void;
  onExportDocx: () => void;
  onExportJson: () => void;
  onPrint: () => void;
  onCopyLink: () => Promise<boolean>;
  onAddComment: () => void;
}

export function DocumentMenuBar({
  editor,
  canEdit,
  aiEnabled,
  aiOpen,
  aiSuggestionsEnabled,
  voiceOpen,
  commentsOpen,
  commentCount,
  mode,
  pageSize,
  outlineOpen,
  rulerVisible,
  exporting,
  onNewDocument,
  onOpenDashboard,
  onOpenShare,
  onToggleComments,
  onToggleAi,
  onToggleAiSuggestions,
  onToggleVoice,
  onToggleOutline,
  onToggleRuler,
  onModeChange,
  onPageSizeChange,
  onExportDocx,
  onExportJson,
  onPrint,
  onCopyLink,
  onAddComment,
}: DocumentMenuBarProps) {
  const state = useToolbarState(editor);
  const history = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });

  const [dialog, setDialog] = useState<MenuDialog>(null);
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    const ok = await onCopyLink();
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const insertDate = () => {
    const date = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    editor.chain().focus().insertContent(date).run();
  };

  return (
    <>
      <nav
        className="cw-menu-bar flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-white px-2 py-0.5"
        aria-label="Document menu"
      >
        <Dropdown label="File" widthClass="w-64" trigger={<MenuTrigger label="File" />}>
          {(close) => (
            <div>
              <MenuItem
                onSelect={() => {
                  onNewDocument();
                  close();
                }}
              >
                <FilePlus className={ICON} /> New document
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  onOpenDashboard();
                  close();
                }}
              >
                <FolderOpen className={ICON} /> Open dashboard
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  onOpenShare();
                  close();
                }}
              >
                <Share2 className={ICON} /> Share
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  void copyLink();
                  close();
                }}
              >
                {copied ? <Check className={`${ICON} text-emerald-600`} /> : <Link2 className={ICON} />}
                {copied ? 'Link copied' : 'Copy link'}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  onExportDocx();
                  close();
                }}
              >
                {exporting ? <Loader2 className={`${ICON} animate-spin`} /> : <Download className={ICON} />}
                Download as .docx
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  onExportJson();
                  close();
                }}
              >
                <FileJson className={ICON} /> Download as .json
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  onPrint();
                  close();
                }}
              >
                <Printer className={ICON} /> Print / Save as PDF
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  setDialog('page-setup');
                  close();
                }}
              >
                <Settings2 className={ICON} /> Page setup
              </MenuItem>
            </div>
          )}
        </Dropdown>

        <Dropdown label="Edit" widthClass="w-60" trigger={<MenuTrigger label="Edit" />}>
          {(close) => (
            <div>
              <MenuItem
                disabled={!canEdit || !history.canUndo}
                onSelect={() => {
                  editor.chain().focus().undo().run();
                  close();
                }}
              >
                <Undo2 className={ICON} /> Undo <Shortcut>Ctrl+Z</Shortcut>
              </MenuItem>
              <MenuItem
                disabled={!canEdit || !history.canRedo}
                onSelect={() => {
                  editor.chain().focus().redo().run();
                  close();
                }}
              >
                <Redo2 className={ICON} /> Redo <Shortcut>Ctrl+Y</Shortcut>
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  editor.chain().focus().selectAll().run();
                  close();
                }}
              >
                Select all <Shortcut>Ctrl+A</Shortcut>
              </MenuItem>
              <MenuItem
                disabled={!canEdit}
                onSelect={() => {
                  editor.chain().focus().unsetAllMarks().clearNodes().run();
                  close();
                }}
              >
                <Eraser className={ICON} /> Clear formatting
              </MenuItem>
            </div>
          )}
        </Dropdown>

        <Dropdown label="View" widthClass="w-64" trigger={<MenuTrigger label="View" />}>
          {(close) => (
            <div>
              <MenuItem
                active={mode === 'page'}
                onSelect={() => {
                  onModeChange('page');
                  close();
                }}
              >
                <FileText className={ICON} /> Page view
                {mode === 'page' && <CheckMark />}
              </MenuItem>
              <MenuItem
                active={mode === 'pageless'}
                onSelect={() => {
                  onModeChange('pageless');
                  close();
                }}
              >
                <ScrollText className={ICON} /> Pageless view
                {mode === 'pageless' && <CheckMark />}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  onToggleOutline();
                  close();
                }}
              >
                <PanelLeft className={ICON} /> {outlineOpen ? 'Hide' : 'Show'} document outline
                {outlineOpen && <CheckMark />}
              </MenuItem>
              <MenuItem
                disabled={mode !== 'page'}
                onSelect={() => {
                  onToggleRuler();
                  close();
                }}
              >
                <Ruler className={ICON} /> {rulerVisible ? 'Hide' : 'Show'} ruler
                {mode === 'page' && rulerVisible && <CheckMark />}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  onToggleComments();
                  close();
                }}
              >
                <MessageSquare className={ICON} /> {commentsOpen ? 'Hide' : 'Show'} comments
                {commentCount > 0 && (
                  <span className="ml-auto rounded-full bg-indigo-600 px-1.5 text-[10px] font-semibold leading-4 text-white">
                    {commentCount}
                  </span>
                )}
              </MenuItem>
              {aiEnabled && (
                <MenuItem
                  onSelect={() => {
                    onToggleAi();
                    close();
                  }}
                >
                  <Sparkles className={ICON} /> {aiOpen ? 'Hide' : 'Show'} AI assistant
                  {aiOpen && <CheckMark />}
                </MenuItem>
              )}
              {aiEnabled && (
                <MenuItem
                  onSelect={() => {
                    onToggleAiSuggestions();
                    close();
                  }}
                >
                  <Sparkles className={ICON} /> Live grammar suggestions
                  {aiSuggestionsEnabled && <CheckMark />}
                </MenuItem>
              )}
              {aiEnabled && (
                <MenuItem
                  onSelect={() => {
                    onToggleVoice();
                    close();
                  }}
                >
                  <Mic className={ICON} /> Voice assistant
                  {voiceOpen && <CheckMark />}
                </MenuItem>
              )}
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  setDialog('word-count');
                  close();
                }}
              >
                <Hash className={ICON} /> Word count
              </MenuItem>
            </div>
          )}
        </Dropdown>

        <Dropdown
          label="Insert"
          widthClass="w-60"
          disabled={!canEdit}
          trigger={<MenuTrigger label="Insert" />}
        >
          {(close) => (
            <div>
              <MenuItem
                onSelect={() => {
                  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
                  close();
                }}
              >
                <Table className={ICON} /> Table
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  setDialog('image');
                  close();
                }}
              >
                <ImageIcon className={ICON} /> Image
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  setDialog('link');
                  close();
                }}
              >
                <Link2 className={ICON} /> Link
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  editor.chain().focus().setHorizontalRule().run();
                  close();
                }}
              >
                <Minus className={ICON} /> Horizontal rule
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  editor.chain().focus().setPageBreak().run();
                  close();
                }}
              >
                <Scissors className={ICON} /> Page break
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  insertDate();
                  close();
                }}
              >
                <CalendarDays className={ICON} /> Date
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  onAddComment();
                  close();
                }}
              >
                <MessageSquare className={ICON} /> Comment
              </MenuItem>
            </div>
          )}
        </Dropdown>

        <Dropdown
          label="Format"
          widthClass="w-64"
          disabled={!canEdit}
          trigger={<MenuTrigger label="Format" />}
        >
          {(close) => (
            <div>
              <MenuItem
                active={state.bold}
                onSelect={() => {
                  editor.chain().focus().toggleBold().run();
                  close();
                }}
              >
                <Bold className={ICON} /> Bold <Shortcut>Ctrl+B</Shortcut>
              </MenuItem>
              <MenuItem
                active={state.italic}
                onSelect={() => {
                  editor.chain().focus().toggleItalic().run();
                  close();
                }}
              >
                <Italic className={ICON} /> Italic <Shortcut>Ctrl+I</Shortcut>
              </MenuItem>
              <MenuItem
                active={state.underline}
                onSelect={() => {
                  editor.chain().focus().toggleUnderline().run();
                  close();
                }}
              >
                <Underline className={ICON} /> Underline <Shortcut>Ctrl+U</Shortcut>
              </MenuItem>
              <MenuItem
                active={state.strike}
                onSelect={() => {
                  editor.chain().focus().toggleStrike().run();
                  close();
                }}
              >
                <Strikethrough className={ICON} /> Strikethrough
              </MenuItem>
              <MenuItem
                active={state.highlight.length > 0}
                onSelect={() => {
                  editor.chain().focus().toggleHighlight({ color: HIGHLIGHT_COLOR }).run();
                  close();
                }}
              >
                <Highlighter className={ICON} /> Highlight
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  applyParagraphStyle(editor, 'normal');
                  close();
                }}
              >
                <Type className={ICON} /> Normal text
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  applyParagraphStyle(editor, 'h1');
                  close();
                }}
              >
                Heading 1
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  applyParagraphStyle(editor, 'h2');
                  close();
                }}
              >
                Heading 2
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  applyParagraphStyle(editor, 'h3');
                  close();
                }}
              >
                Heading 3
              </MenuItem>
              <MenuSeparator />
              <div className="grid grid-cols-4 gap-0.5">
                {(
                  [
                    { value: 'left', label: 'Align left', Icon: AlignLeft },
                    { value: 'center', label: 'Align center', Icon: AlignCenter },
                    { value: 'right', label: 'Align right', Icon: AlignRight },
                    { value: 'justify', label: 'Justify', Icon: AlignJustify },
                  ] as const
                ).map(({ value, label, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={state.alignment === value || (value === 'left' && state.alignment === null)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      editor.chain().focus().setTextAlign(value).run();
                      close();
                    }}
                    className={[
                      'inline-flex h-9 items-center justify-center rounded text-slate-700 hover:bg-slate-100',
                      state.alignment === value || (value === 'left' && state.alignment === null)
                        ? 'bg-slate-200 text-slate-900'
                        : '',
                    ].join(' ')}
                  >
                    <Icon className={ICON} />
                  </button>
                ))}
              </div>
              <MenuSeparator />
              <MenuItem
                active={state.bulletList}
                onSelect={() => {
                  editor.chain().focus().toggleBulletList().run();
                  close();
                }}
              >
                <List className={ICON} /> Bulleted list
              </MenuItem>
              <MenuItem
                active={state.orderedList}
                onSelect={() => {
                  editor.chain().focus().toggleOrderedList().run();
                  close();
                }}
              >
                <ListOrdered className={ICON} /> Numbered list
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  editor.chain().focus().outdent().run();
                  close();
                }}
              >
                <IndentDecrease className={ICON} /> Decrease indent
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  editor.chain().focus().indent().run();
                  close();
                }}
              >
                <IndentIncrease className={ICON} /> Increase indent
              </MenuItem>
            </div>
          )}
        </Dropdown>

        <Dropdown label="Tools" widthClass="w-60" trigger={<MenuTrigger label="Tools" />}>
          {(close) => (
            <div>
              <MenuItem
                onSelect={() => {
                  setDialog('word-count');
                  close();
                }}
              >
                <Hash className={ICON} /> Word count
              </MenuItem>
              {aiEnabled && (
                <MenuItem
                  onSelect={() => {
                    onToggleAi();
                    close();
                  }}
                >
                  <Sparkles className={ICON} /> Ask AI assistant
                </MenuItem>
              )}
              {aiEnabled && (
                <MenuItem
                  onSelect={() => {
                    onToggleVoice();
                    close();
                  }}
                >
                  <Mic className={ICON} /> Voice assistant
                </MenuItem>
              )}
              <MenuSeparator />
              <MenuItem
                onSelect={() => {
                  setDialog('shortcuts');
                  close();
                }}
              >
                <Keyboard className={ICON} /> Keyboard shortcuts
              </MenuItem>
            </div>
          )}
        </Dropdown>

        <Dropdown label="Help" widthClass="w-56" trigger={<MenuTrigger label="Help" />}>
          {(close) => (
            <div>
              <MenuItem
                onSelect={() => {
                  setDialog('shortcuts');
                  close();
                }}
              >
                <Keyboard className={ICON} /> Keyboard shortcuts
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  setDialog('about');
                  close();
                }}
              >
                <FileText className={ICON} /> About CollabWrite
              </MenuItem>
            </div>
          )}
        </Dropdown>

        <div className="ml-auto flex items-center gap-0.5">
          {aiEnabled && canEdit && (
            <ToolbarButton
              label={voiceOpen ? 'Close voice assistant' : 'Open voice assistant'}
              active={voiceOpen}
              pressed={voiceOpen}
              onClick={onToggleVoice}
            >
              <Mic className={ICON} />
            </ToolbarButton>
          )}
          <ToolbarButton
            label={outlineOpen ? 'Hide document outline' : 'Show document outline'}
            active={outlineOpen}
            pressed={outlineOpen}
            onClick={onToggleOutline}
          >
            <PanelLeft className={ICON} />
          </ToolbarButton>
          <ToolbarButton
            label={mode === 'page' ? 'Switch to pageless view' : 'Switch to page view'}
            onClick={() => onModeChange(mode === 'page' ? 'pageless' : 'page')}
          >
            {mode === 'page' ? <ScrollText className={ICON} /> : <FileText className={ICON} />}
          </ToolbarButton>
          {mode === 'page' && (
            <ToolbarButton
              label={rulerVisible ? 'Hide ruler' : 'Show ruler'}
              active={rulerVisible}
              pressed={rulerVisible}
              onClick={onToggleRuler}
            >
              <Ruler className={ICON} />
            </ToolbarButton>
          )}
        </div>
      </nav>

      {dialog === 'word-count' && (
        <WordCountDialog editor={editor} onClose={() => setDialog(null)} />
      )}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
      {dialog === 'page-setup' && (
        <PageSetupDialog
          mode={mode}
          pageSize={pageSize}
          onModeChange={onModeChange}
          onPageSizeChange={onPageSizeChange}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'link' && <LinkDialog editor={editor} onClose={() => setDialog(null)} />}
      {dialog === 'image' && <ImageDialog editor={editor} onClose={() => setDialog(null)} />}
    </>
  );
}
