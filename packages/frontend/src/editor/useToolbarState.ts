import { useEditorState } from '@tiptap/react';
import type { Editor } from '@tiptap/core';

export type ParagraphStyle = 'normal' | 'title' | 'subtitle' | 'h1' | 'h2' | 'h3';
export type Alignment = 'left' | 'center' | 'right' | 'justify';

export interface ToolbarState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  superscript: boolean;
  subscript: boolean;
  blockquote: boolean;
  bulletList: boolean;
  orderedList: boolean;
  paragraphStyle: ParagraphStyle;
  fontFamily: string;
  fontSize: string;
  color: string;
  highlight: string;
  lineHeight: string;
  spacing: string;
  alignment: Alignment | null;
  link: string;
  canUndo: boolean;
  canRedo: boolean;
  inTable: boolean;
  canMergeCells: boolean;
  canSplitCell: boolean;
}

function currentAlignment(editor: Editor): Alignment | null {
  const block = editor.isActive('heading') ? 'heading' : 'paragraph';
  const value = (editor.getAttributes(block).textAlign as string | undefined) ?? null;
  if (value === 'left' || value === 'center' || value === 'right' || value === 'justify') {
    return value;
  }
  return null;
}

function currentParagraphStyle(editor: Editor): ParagraphStyle {
  if (editor.isActive('documentTitle')) return 'title';
  if (editor.isActive('subtitle')) return 'subtitle';
  if (editor.isActive('heading', { level: 1 })) return 'h1';
  if (editor.isActive('heading', { level: 2 })) return 'h2';
  if (editor.isActive('heading', { level: 3 })) return 'h3';
  return 'normal';
}

export function useToolbarState(editor: Editor): ToolbarState {
  return useEditorState({
    editor,
    selector: ({ editor: current }): ToolbarState => {
      const textStyle = current.getAttributes('textStyle');
      const block = current.isActive('heading') ? 'heading' : 'paragraph';
      const blockAttributes = current.getAttributes(block);
      return {
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        strike: current.isActive('strike'),
        code: current.isActive('code'),
        superscript: current.isActive('superscript'),
        subscript: current.isActive('subscript'),
        blockquote: current.isActive('blockquote'),
        bulletList: current.isActive('bulletList'),
        orderedList: current.isActive('orderedList'),
        paragraphStyle: currentParagraphStyle(current),
        fontFamily: (textStyle.fontFamily as string | undefined) ?? '',
        fontSize: (textStyle.fontSize as string | undefined) ?? '',
        color: (textStyle.color as string | undefined) ?? '',
        highlight: (current.getAttributes('highlight').color as string | undefined) ?? '',
        lineHeight: (blockAttributes.lineHeight as string | undefined) ?? '1',
        spacing: (blockAttributes.spacing as string | undefined) ?? 'none',
        alignment: currentAlignment(current),
        link: (current.getAttributes('link').href as string | undefined) ?? '',
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
        inTable: current.isActive('table'),
        canMergeCells: current.can().mergeCells(),
        canSplitCell: current.can().splitCell(),
      };
    },
  });
}
