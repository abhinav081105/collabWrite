import type {
  AiChatMessage,
  AiCompleteRequest,
  AiRewriteAction,
  AiRewriteRequest,
  AiSuggestRequest,
} from '@collabwrite/shared';

/**
 * Server-owned prompt for structured inline suggestions. The client supplies
 * only the text chunk and context, never the system prompt.
 */
export const SUGGEST_SYSTEM_PROMPT = [
  'You are an inline writing assistant inside a collaborative document editor.',
  'Find genuine grammar, spelling, clarity, style, and formatting issues in the TARGET TEXT.',
  'Return ONLY a JSON object of the form {"suggestions":[...]} with no prose or code fences.',
  'Each item must have:',
  '- "from" and "to": 0-based character offsets into TARGET TEXT (JavaScript string indices, end exclusive)',
  '- "original": the exact substring of TARGET TEXT from "from" to "to"',
  '- "replacement": the corrected text (minimal change; empty string only for a clear deletion)',
  '- "category": one of "grammar", "spelling", "clarity", "style", "formatting"',
  '- "explanation": one short sentence describing the issue',
  'Rules:',
  '- Preserve the author’s meaning, voice, terminology, names, and language; do not rewrite whole passages.',
  '- Never invent facts, figures, quotes, or citations.',
  '- Only report real issues; return {"suggestions":[]} when the text is already clean.',
  '- No overlapping ranges, at most 8 suggestions, and never include surrounding context in a range.',
].join('\n');

export function buildSuggestMessages(input: AiSuggestRequest): AiChatMessage[] {
  const parts: string[] = [];
  if (input.contextBefore) parts.push(`CONTEXT BEFORE (read-only):\n${input.contextBefore}`);
  parts.push(`TARGET TEXT:\n${input.text}`);
  if (input.contextAfter) parts.push(`CONTEXT AFTER (read-only):\n${input.contextAfter}`);
  parts.push(
    'Return JSON only. All "from" and "to" offsets refer exclusively to TARGET TEXT above.',
  );
  return [
    { role: 'system', content: SUGGEST_SYSTEM_PROMPT },
    { role: 'user', content: parts.join('\n\n') },
  ];
}

const REWRITE_RULES = [
  'You edit a selection inside a collaborative document.',
  'Return ONLY the rewritten selection as GitHub-Flavored Markdown.',
  'Never wrap the response in code fences or add commentary, apologies, or explanations.',
  'Preserve the original meaning, names, terminology, language, and author voice.',
  'Never invent facts, figures, quotes, or citations.',
].join('\n');

const REWRITE_PROMPTS: Record<AiRewriteAction, string> = {
  'fix-grammar':
    'Fix grammar, spelling, and punctuation errors only. Do not change wording, tone, or structure where it is already correct.',
  'improve-clarity':
    'Improve clarity and flow: remove ambiguity, redundancy, and awkward phrasing while preserving the exact meaning and voice.',
  shorten:
    'Make the text more concise while keeping every essential point, fact, and the original tone.',
  format:
    'Improve the formatting and structure only (headings, lists, tables, emphasis, paragraph breaks). Do not change the wording or meaning.',
  expand:
    'Develop the ideas slightly with richer, more precise phrasing using only information already present in the context. Never invent facts.',
};

/** Server-owned prompts for selection quick actions. */
export function buildRewriteMessages(input: AiRewriteRequest): AiChatMessage[] {
  const parts: string[] = [];
  if (input.contextBefore) parts.push(`CONTEXT BEFORE (do not rewrite):\n${input.contextBefore}`);
  if (input.contextAfter) parts.push(`CONTEXT AFTER (do not rewrite):\n${input.contextAfter}`);
  parts.push('SELECTION TO REWRITE:\n' + input.text);
  return [
    { role: 'system', content: `${REWRITE_RULES}\n\n${REWRITE_PROMPTS[input.action]}` },
    { role: 'user', content: parts.join('\n\n') },
  ];
}

const GHOST_SYSTEM_PROMPT = [
  'You provide inline autocomplete inside a document editor.',
  'Continue the TEXT BEFORE CURSOR naturally in the same voice, tense, and formatting.',
  'Return ONLY the continuation text — no quotes, no code fences, no commentary, and never repeat any words from TEXT BEFORE CURSOR.',
  'Write at most one short sentence or a natural phrase (roughly 5 to 25 words).',
  'Never invent specific facts, names, figures, or citations.',
  'If the text is a complete thought and should end, return an empty response.',
].join('\n');

export function buildCompleteMessages(input: AiCompleteRequest): AiChatMessage[] {
  const parts = [`TEXT BEFORE CURSOR:\n${input.text}`];
  if (input.contextAfter) parts.push(`TEXT AFTER CURSOR (do not repeat):\n${input.contextAfter}`);
  parts.push('Return only the continuation text.');
  return [
    { role: 'system', content: GHOST_SYSTEM_PROMPT },
    { role: 'user', content: parts.join('\n\n') },
  ];
}

export const VOICE_SYSTEM_PROMPT = [
  'You handle voice input in a document editor.',
  'Transcribe the user’s speech accurately, preserving language and punctuation.',
  'Decide whether the user is dictating text or issuing an editing command.',
  'Return ONLY a JSON object: {"transcript":"...","intent":"dictate"|"command","instruction":"..."}.',
  'For "dictate", "instruction" must be empty and "transcript" is the exact text to insert.',
  'For "command", set "instruction" to a concise editing instruction (e.g. "fix grammar" or "make a bullet list") and "transcript" to any dictated text included.',
  'Commands include grammar fixes, formatting, summarising, shortening, translating, or asking the AI to write something.',
].join('\n');

/** Server-owned prompt for audio transcription + voice intent via the Omni model. */
