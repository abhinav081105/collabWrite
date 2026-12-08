import { Node, mergeAttributes } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    documentTitle: {
      setDocumentTitle: () => ReturnType;
      toggleDocumentTitle: () => ReturnType;
    };
    subtitle: {
      setSubtitle: () => ReturnType;
      toggleSubtitle: () => ReturnType;
    };
  }
}

/**
 * Google-Docs-style Title block. Rendered as an <h1 data-document-title> so it
 * is semantic and parseable, while remaining a single inline-content block.
 */
export const DocumentTitle = Node.create({
  name: 'documentTitle',
  group: 'block',
  content: 'inline*',
  defining: true,

  parseHTML() {
    return [{ tag: 'h1[data-document-title]', priority: 1000 }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'h1',
      mergeAttributes({ 'data-document-title': 'true', class: 'cw-title' }, HTMLAttributes),
      0,
    ];
  },

  addCommands() {
    return {
      setDocumentTitle: () => ({ commands }) => commands.setNode(this.name),
      toggleDocumentTitle: () => ({ commands }) => commands.toggleNode(this.name, 'paragraph'),
    };
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        if (!this.editor.isActive(this.name)) return false;
        return this.editor.chain().splitBlock().setParagraph().run();
      },
    };
  },
});

/**
 * Google-Docs-style Subtitle block, rendered as <p data-subtitle>.
 */
export const Subtitle = Node.create({
  name: 'subtitle',
  group: 'block',
  content: 'inline*',
  defining: true,

  parseHTML() {
    return [{ tag: 'p[data-subtitle]', priority: 1000 }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'p',
      mergeAttributes({ 'data-subtitle': 'true', class: 'cw-subtitle' }, HTMLAttributes),
      0,
    ];
  },

  addCommands() {
    return {
      setSubtitle: () => ({ commands }) => commands.setNode(this.name),
      toggleSubtitle: () => ({ commands }) => commands.toggleNode(this.name, 'paragraph'),
    };
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        if (!this.editor.isActive(this.name)) return false;
        return this.editor.chain().splitBlock().setParagraph().run();
      },
    };
  },
});
