import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { AiSuggestRequestSchema, AiSuggestResponseSchema } from '@collabwrite/shared';
import type { AiChatRole, AiSuggestRequest, AiSuggestResponse, AiSuggestion } from '@collabwrite/shared';

export interface DocumentTextBlock {
  /** Character offsets in the extracted plain text. */
  fromChar: number;
  toChar: number;
  /** ProseMirror positions of the block's content. */
  from: number;
  to: number;
  /** ProseMirror positions of the whole node. */
  start: number;
  end: number;
}

export interface DocumentTextMap {
  text: string;
  /** ProseMirror position of each character in `text`. Separators map to block boundaries. */
  charToPos: number[];
  blocks: DocumentTextBlock[];
}

export interface InlineAiSuggestion extends AiSuggestion {
  /** ProseMirror document positions of the suggested replacement range. */
  from: number;
  to: number;
}

const CONTEXT_CHARS = 600;
const MIN_CHUNK_CHARS = 20;
const MAX_CHUNK_CHARS = 4000;

/** Extracts plain text with a character-index → ProseMirror-position map. */
export function mapDocumentText(doc: ProseMirrorNode): DocumentTextMap {
  let text = '';
  const charToPos: number[] = [];
  const blocks: DocumentTextBlock[] = [];

  doc.forEach((block, blockPos) => {
    if (blocks.length > 0) {
      charToPos.push(blockPos);
      text += '\n';
    }
    const fromChar = text.length;
    const from = blockPos + 1;
    const to = blockPos + block.nodeSize - 1;
    doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isText || !node.text) return;
      for (let index = 0; index < node.text.length; index += 1) {
        charToPos.push(pos + index);
        text += node.text[index];
      }
    });
    blocks.push({
      fromChar,
      toChar: text.length,
      from,
      to,
      start: blockPos,
      end: blockPos + block.nodeSize,
    });
  });

  return { text, charToPos, blocks };
}

/** Picks the block(s) covering a cursor/selection as the editable suggestion chunk. */
export function selectSuggestionChunk(
  map: DocumentTextMap,
  from: number,
  to: number,
): { text: string; offset: number; contextBefore?: string; contextAfter?: string } | null {
  const overlapping = map.blocks.filter((block) => block.end >= from && block.start <= to);
  if (overlapping.length === 0) return null;
  const first = overlapping[0]!;
  const last = overlapping[overlapping.length - 1]!;
  const offset = first.fromChar;
  let chunk = map.text.slice(offset, last.toChar);
  if (chunk.trim().length < MIN_CHUNK_CHARS) return null;
  if (chunk.length > MAX_CHUNK_CHARS) chunk = chunk.slice(0, MAX_CHUNK_CHARS);

  const contextBefore = map.text.slice(Math.max(0, offset - CONTEXT_CHARS), offset) || undefined;
  const contextAfter =
    map.text.slice(offset + chunk.length, offset + chunk.length + CONTEXT_CHARS) || undefined;
  return { text: chunk, offset, contextBefore, contextAfter };
}

/**
 * Maps a document-character suggestion back to ProseMirror positions and
 * rejects it unless the quoted text still matches the current document.
 */
export function resolveSuggestionRange(
  doc: ProseMirrorNode,
  map: DocumentTextMap,
  suggestion: AiSuggestion,
): InlineAiSuggestion | null {
  const from = map.charToPos[suggestion.from];
  const lastPos = map.charToPos[suggestion.to - 1];
  if (from === undefined || lastPos === undefined) return null;
  const to = lastPos + 1;
  if (to <= from || to > doc.content.size) return null;
  if (doc.textBetween(from, to, '\n') !== suggestion.original) return null;
  return { ...suggestion, from, to };
}

/** Calls `POST /ai/suggest` and validates the structured response. */
export async function requestSuggestions(
  apiUrl: string,
  input: Omit<AiSuggestRequest, 'role' | 'offset'> & { offset?: number; role?: AiChatRole },
  signal?: AbortSignal,
): Promise<AiSuggestResponse> {
  const body = AiSuggestRequestSchema.parse(input);
  const response = await fetch(`${apiUrl}/ai/suggest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`AI suggestions failed (${response.status})${detail ? `: ${detail.slice(0, 160)}` : ''}`);
  }
  const parsed = AiSuggestResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error('AI suggestions returned an unexpected response');
  return parsed.data;
}

/** Stable key for dismissing a suggestion so it does not reappear on the next pass. */
export function suggestionKey(suggestion: Pick<AiSuggestion, 'from' | 'to' | 'original'>): string {
  return `${suggestion.from}:${suggestion.to}:${suggestion.original}`;
}
