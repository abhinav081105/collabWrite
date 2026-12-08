import type { Editor } from '@tiptap/core';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  Undo2,
} from 'lucide-react';
import { ToolbarButton, ToolbarDivider, ToolbarSelect } from './ui/ToolbarPrimitives';
import ExportPdfButton from './toolbar/controls/ExportPdfButton';
import { useToolbarState } from '../editor/useToolbarState';
import {
  ClearFormattingButton,
  FontFamilyControl,
  FontSizeControl,
  HighlightControl,
  ImageControl,
  InsertControl,
  LineHeightControl,
  LinkControl,
  ParagraphSpacingControl,
  STYLE_OPTIONS,
  TableControl,
  TextColorControl,
  applyParagraphStyle,
} from './toolbar/controls';

const ICON = 'h-4 w-4';

export function FormatToolbar({ editor }: { editor: Editor }) {
  const state = useToolbarState(editor);
  const hasSelection = !editor.state.selection.empty;
  const styleLabel = STYLE_OPTIONS.find((option) => option.value === state.paragraphStyle)?.label ?? 'Normal text';

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 px-2 py-1.5"
    >
      <ToolbarButton
        label="Undo"
        shortcut="Ctrl+Z"
        disabled={!state.canUndo}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2 className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Redo"
        shortcut="Ctrl+Y"
        disabled={!state.canRedo}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2 className={ICON} />
      </ToolbarButton>

      <ToolbarDivider />

      <ToolbarSelect
        label="Paragraph style"
        value={state.paragraphStyle}
        displayValue={styleLabel}
        options={STYLE_OPTIONS}
        widthClass="w-48"
        onChange={(value) => applyParagraphStyle(editor, value)}
      />
      <FontFamilyControl editor={editor} value={state.fontFamily} />
      <FontSizeControl editor={editor} value={state.fontSize} />

      <ToolbarDivider />

      <ToolbarButton
        label="Bold"
        shortcut="Ctrl+B"
        active={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        shortcut="Ctrl+I"
        active={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Underline"
        shortcut="Ctrl+U"
        active={state.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Strikethrough"
        shortcut="Ctrl+Shift+S"
        active={state.strike}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Inline code"
        shortcut="Ctrl+E"
        active={state.code}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <Code className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Superscript"
        shortcut="Ctrl+."
        active={state.superscript}
        onClick={() => editor.chain().focus().toggleSuperscript().run()}
      >
        <Superscript className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Subscript"
        shortcut="Ctrl+,"
        active={state.subscript}
        onClick={() => editor.chain().focus().toggleSubscript().run()}
      >
        <Subscript className={ICON} />
      </ToolbarButton>
      <TextColorControl editor={editor} value={state.color} />
      <HighlightControl editor={editor} value={state.highlight} />
      <ClearFormattingButton editor={editor} />

      <ToolbarDivider />

      <ToolbarButton
        label="Align left"
        shortcut="Ctrl+Shift+L"
        active={state.alignment === null || state.alignment === 'left'}
        onClick={() => editor.chain().focus().setTextAlign('left').run()}
      >
        <AlignLeft className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Align center"
        shortcut="Ctrl+Shift+E"
        active={state.alignment === 'center'}
        onClick={() => editor.chain().focus().setTextAlign('center').run()}
      >
        <AlignCenter className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Align right"
        shortcut="Ctrl+Shift+R"
        active={state.alignment === 'right'}
        onClick={() => editor.chain().focus().setTextAlign('right').run()}
      >
        <AlignRight className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Justify"
        shortcut="Ctrl+Shift+J"
        active={state.alignment === 'justify'}
        onClick={() => editor.chain().focus().setTextAlign('justify').run()}
      >
        <AlignJustify className={ICON} />
      </ToolbarButton>

      <ToolbarDivider />

      <ToolbarButton
        label="Bulleted list"
        shortcut="Ctrl+Shift+8"
        active={state.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        shortcut="Ctrl+Shift+7"
        active={state.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Decrease indent"
        shortcut="Ctrl+["
        onClick={() => editor.chain().focus().outdent().run()}
      >
        <IndentDecrease className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Increase indent"
        shortcut="Ctrl+]"
        onClick={() => editor.chain().focus().indent().run()}
      >
        <IndentIncrease className={ICON} />
      </ToolbarButton>
      <ToolbarButton
        label="Blockquote"
        shortcut="Ctrl+Shift+B"
        active={state.blockquote}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote className={ICON} />
      </ToolbarButton>
      <LineHeightControl editor={editor} value={state.lineHeight} />
      <ParagraphSpacingControl editor={editor} value={state.spacing} />

      <ToolbarDivider />

      <LinkControl editor={editor} value={state.link} hasSelection={hasSelection} />
      <ImageControl editor={editor} />
        <ExportPdfButton editor={editor} />
      <TableControl
        editor={editor}
        inTable={state.inTable}
        canMergeCells={state.canMergeCells}
        canSplitCell={state.canSplitCell}
      />
      <InsertControl editor={editor} />
    </div>
  );
}
