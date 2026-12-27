import type { Extensions } from '@tiptap/core';
import { getSchema } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, FontFamily, FontSize, Color } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Collaboration from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import { Placeholder, CharacterCount } from '@tiptap/extensions';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import type * as Y from 'yjs';
import { Indent } from './extensions/indent';
import { ParagraphSpacing } from './extensions/paragraph-spacing';
import { LineHeight } from './extensions/line-height';
import { DocumentTitle, Subtitle } from './extensions/title';
import { PageBreak } from './extensions/page-break';
import { CommentAnchors } from './extensions/comment-anchors';
import { AiSuggestions } from './extensions/ai-suggestions';
import { AiGhost } from './extensions/ai-ghost';

export interface EditorCollaboration {
  document: Y.Doc;
  provider: HocuspocusProvider;
  user: { name: string; color: string };
}

export interface BuildEditorExtensionsOptions {
  collaboration?: EditorCollaboration;
  placeholder?: string;
  aiSuggestionsOnSelect?: (id: string) => void;
  aiGhostOnAccept?: () => void;
  aiGhostOnDismiss?: () => void;
}

const BLOCK_TYPES = ['paragraph', 'heading', 'documentTitle', 'subtitle'];

export function buildEditorExtensions(options: BuildEditorExtensionsOptions = {}): Extensions {
  const { collaboration } = options;

  const starterKitOptions = {
    link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
  };

  const extensions: Extensions = [
    collaboration
      ? StarterKit.configure({ ...starterKitOptions, undoRedo: false })
      : StarterKit.configure(starterKitOptions),
    TextStyle,
    FontFamily,
    FontSize,
    Color,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: BLOCK_TYPES }),
    Image.configure({ inline: false, allowBase64: true }),
    TableKit.configure({ table: { resizable: true } }),
    Subscript,
    Superscript,
    DocumentTitle,
    Subtitle,
    PageBreak,
    CommentAnchors,
    AiSuggestions.configure({ onSelect: options.aiSuggestionsOnSelect }),
    AiGhost.configure({
      onAccept: options.aiGhostOnAccept,
      onDismiss: options.aiGhostOnDismiss,
    }),
    Indent,
    ParagraphSpacing,
    LineHeight,
    Placeholder.configure({ placeholder: options.placeholder ?? 'Start writing your document…' }),
    CharacterCount,
  ];

  if (collaboration) {
    extensions.push(
      Collaboration.configure({ document: collaboration.document }),
      CollaborationCaret.configure({ provider: collaboration.provider, user: collaboration.user }),
    );
  }

  return extensions;
}

let staticSchema: Schema | null = null;

export function getStaticEditorSchema(): Schema {
  if (!staticSchema) staticSchema = getSchema(buildEditorExtensions());
  return staticSchema;
}
