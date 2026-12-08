import type { JSONContent } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { htmlToContent, markdownToContent } from './markdown';

export interface Template {
  id: string;
  name: string;
  content: JSONContent[];
  createdAt: string;
}

export interface PendingTemplate {
  name: string;
  content: JSONContent[];
}

const STORAGE_KEY = 'collabwrite:templates';
const PENDING_KEY = 'collabwrite:pending-template';
export const MAX_TEMPLATE_BYTES = 2 * 1024 * 1024;

export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemplateError';
  }
}

function createId(): string {
  return `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function isJsonContent(value: unknown): value is JSONContent {
  return typeof value === 'object' && value !== null && typeof (value as JSONContent).type === 'string';
}

function normalizeJsonDocument(value: unknown): JSONContent[] {
  if (Array.isArray(value)) {
    if (!value.every(isJsonContent)) throw new TemplateError('The JSON template is not a valid document.');
    return value;
  }
  if (isJsonContent(value)) {
    if (value.type === 'doc') {
      const content = value.content;
      if (content === undefined) return [];
      if (!Array.isArray(content) || !content.every(isJsonContent)) {
        throw new TemplateError('The JSON template is not a valid document.');
      }
      return content;
    }
    return [value];
  }
  throw new TemplateError('The JSON template is not a valid document.');
}

function extensionOf(fileName: string): string {
  const match = /\.([^.]+)$/.exec(fileName.toLowerCase());
  return match ? match[1]! : '';
}

export async function parseTemplateFile(
  file: File,
  schema: Schema,
): Promise<PendingTemplate> {
  if (file.size > MAX_TEMPLATE_BYTES) {
    throw new TemplateError('Template files must be 2 MB or smaller.');
  }

  const name = file.name.replace(/\.[^.]+$/, '').trim() || 'Template';
  const ext = extensionOf(file.name);

  if (ext === 'md' || ext === 'markdown' || ext === 'txt' || ext === 'text') {
    return { name, content: markdownToContent(schema, await file.text()) };
  }

  if (ext === 'html' || ext === 'htm') {
    return { name, content: htmlToContent(schema, await file.text()) };
  }

  if (ext === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      throw new TemplateError('The JSON template could not be parsed.');
    }
    return { name, content: normalizeJsonDocument(parsed) };
  }

  if (ext === 'docx') {
    const namespace = await import('mammoth');
    const mammoth = ((namespace as { default?: unknown }).default ?? namespace) as typeof namespace;
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.convertToHtml({ arrayBuffer }, { convertImage: mammoth.images.dataUri });
    return { name, content: htmlToContent(schema, result.value) };
  }

  throw new TemplateError(
    `Unsupported template format${ext ? ` ".${ext}"` : ''}. Use Markdown, text, HTML, JSON, or DOCX.`,
  );
}

function headingPrefix(node: JSONContent): string {
  if (node.type === 'heading' && typeof node.attrs?.level === 'number') {
    return `${'#'.repeat(Math.min(6, Math.max(1, node.attrs.level)))} `;
  }
  if (node.type === 'subtitle') return '_Subtitle:_ ';
  if (node.type === 'documentTitle') return '';
  if (node.type === 'listItem' || node.type === 'bulletList' || node.type === 'orderedList') return '- ';
  return '';
}

function collectText(node: JSONContent, lines: string[]): void {
  if (node.type === 'text' && typeof node.text === 'string') {
    const last = lines.length - 1;
    lines[last] = (lines[last] ?? '') + node.text;
    return;
  }
  if (Array.isArray(node.content)) {
    const block = ['paragraph', 'heading', 'subtitle', 'documentTitle', 'listItem', 'blockquote', 'codeBlock'].includes(
      node.type ?? '',
    );
    if (block) lines.push(headingPrefix(node));
    for (const child of node.content) collectText(child, lines);
    if (block && lines[lines.length - 1] === '') lines.pop();
  }
}

export function templateOutline(content: JSONContent[], maxChars = 3000): string {
  const lines: string[] = [''];
  for (const node of content) collectText(node, lines);
  return lines.join('\n').trim().slice(0, maxChars);
}

function load(): Template[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Template =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Template).id === 'string' &&
        typeof (item as Template).name === 'string' &&
        Array.isArray((item as Template).content),
    );
  } catch {
    return [];
  }
}

let templates: Template[] = typeof window === 'undefined' ? [] : load();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function persist(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
  } catch {
    // ignore quota/storage errors
  }
}

export function listTemplates(): Template[] {
  return templates;
}

export function saveTemplate(input: PendingTemplate): Template {
  const template: Template = {
    id: createId(),
    name: input.name,
    content: input.content,
    createdAt: new Date().toISOString(),
  };
  templates = [template, ...templates];
  persist();
  emit();
  return template;
}

export function removeTemplate(id: string): void {
  templates = templates.filter((template) => template.id !== id);
  persist();
  emit();
}

export function subscribeTemplates(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setPendingTemplate(documentId: string, template: PendingTemplate): void {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify({ documentId, ...template }));
  } catch {
    // ignore
  }
}

export function takePendingTemplate(documentId: string): PendingTemplate | null {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { documentId?: string; name?: string; content?: unknown };
    if (parsed.documentId !== documentId || !Array.isArray(parsed.content)) return null;
    window.localStorage.removeItem(PENDING_KEY);
    return { name: typeof parsed.name === 'string' ? parsed.name : 'Template', content: parsed.content as JSONContent[] };
  } catch {
    return null;
  }
}
