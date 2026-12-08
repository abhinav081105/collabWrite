import MarkdownIt from 'markdown-it';
import type { JSONContent } from '@tiptap/core';
import { DOMSerializer, DOMParser as PMDOMParser, type Node as PMNode, type Schema } from '@tiptap/pm/model';

const SAFE_LINK_PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:'];
const SAFE_IMAGE_PROTOCOLS = ['http:', 'https:', 'data:'];

const ALLOWED_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'hr',
  'br',
  'strong',
  'b',
  'em',
  'i',
  's',
  'del',
  'sub',
  'sup',
  'mark',
  'span',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

const ALLOWED_ATTRS: Record<string, readonly string[]> = {
  a: ['href', 'title'],
  img: ['src', 'alt', 'title'],
  th: ['colspan', 'rowspan'],
  td: ['colspan', 'rowspan'],
  code: ['class'],
};

const DROPPED_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'link', 'meta']);

const markdown = new MarkdownIt({
  html: false,
  linkify: false,
  breaks: false,
  typographer: false,
});

export class MarkdownConversionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'MarkdownConversionError';
  }
}

function safeUrl(raw: string, protocols: readonly string[]): string | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
  if (!scheme) return trimmed;
  const protocol = `${scheme[1]!.toLowerCase()}:`;
  return protocols.includes(protocol) ? trimmed : null;
}

function sanitizeElement(element: Element): void {
  for (const child of Array.from(element.children)) {
    const tag = child.tagName.toLowerCase();
    if (DROPPED_TAGS.has(tag)) {
      child.remove();
      continue;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      const parent = child.parentNode;
      if (parent) {
        while (child.firstChild) parent.insertBefore(child.firstChild, child);
        parent.removeChild(child);
      }
      continue;
    }

    const allowed = ALLOWED_ATTRS[tag] ?? [];
    for (const attr of Array.from(child.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || !allowed.includes(name)) {
        child.removeAttribute(attr.name);
        continue;
      }
      if (name === 'href') {
        const safe = safeUrl(attr.value, SAFE_LINK_PROTOCOLS);
        if (safe === null) child.removeAttribute('href');
        else child.setAttribute('href', safe);
      }
      if (name === 'src') {
        const safe = safeUrl(attr.value, SAFE_IMAGE_PROTOCOLS);
        if (safe === null) child.remove();
        else child.setAttribute('src', safe);
      }
    }

    sanitizeElement(child);
  }
}

export function markdownToDoc(schema: Schema, source: string): PMNode {
  const html = markdown.render(source ?? '');
  let container: HTMLDivElement;
  try {
    container = document.createElement('div');
    container.innerHTML = html;
    sanitizeElement(container);
    return PMDOMParser.fromSchema(schema).parse(container);
  } catch (error) {
    throw new MarkdownConversionError('Failed to convert Markdown into editor content.', { cause: error });
  }
}

export function markdownToContent(schema: Schema, source: string): JSONContent[] {
  if ((source ?? '').trim() === '') return [];
  const doc = markdownToDoc(schema, source);
  const content: JSONContent[] = [];
  doc.forEach((node) => {
    content.push(node.toJSON() as JSONContent);
  });
  return content;
}

export function htmlToContent(schema: Schema, source: string): JSONContent[] {
  if ((source ?? '').trim() === '') return [];
  try {
    const container = document.createElement('div');
    container.innerHTML = source;
    sanitizeElement(container);
    const doc = PMDOMParser.fromSchema(schema).parse(container);
    const content: JSONContent[] = [];
    doc.forEach((node) => {
      content.push(node.toJSON() as JSONContent);
    });
    return content;
  } catch (error) {
    throw new MarkdownConversionError('Failed to convert HTML into editor content.', { cause: error });
  }
}

export function markdownToHtml(schema: Schema, source: string): string {
  if ((source ?? '').trim() === '') return '';
  const doc = markdownToDoc(schema, source);
  const serializer = DOMSerializer.fromSchema(schema);
  const fragment = serializer.serializeFragment(doc.content);
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}
