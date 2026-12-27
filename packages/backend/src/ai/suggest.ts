import { z } from 'zod';
import type { AiSuggestRequest, AiSuggestResponse, AiSuggestion } from '@collabwrite/shared';
import { streamChat } from './openrouter.js';
import { buildSuggestMessages } from './prompts.js';

const ModelSuggestionSchema = z.object({
  from: z.number().int().min(0),
  to: z.number().int().min(0),
  original: z.string(),
  replacement: z.string(),
  category: z.enum(['grammar', 'spelling', 'clarity', 'style', 'formatting']),
  explanation: z.string().default(''),
});

const ModelOutputSchema = z.object({
  suggestions: z.array(ModelSuggestionSchema).max(20),
});

const MAX_SUGGESTIONS = 8;

/** Thrown when the upstream model returns unparseable suggestion JSON. */
export class AiSuggestOutputError extends Error {
  readonly code = 'bad_output' as const;
  constructor(message: string) {
    super(message);
    this.name = 'AiSuggestOutputError';
  }
}

/** Extracts a JSON object from a model response, tolerating code fences. */
export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced ? fenced[1]! : trimmed;
  let json: unknown;
  try {
    json = JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end <= start) {
      throw new AiSuggestOutputError('AI did not return a JSON object');
    }
    try {
      json = JSON.parse(candidate.slice(start, end + 1));
    } catch {
      throw new AiSuggestOutputError('AI returned malformed JSON');
    }
  }
  return json;
}

function parseOutput(raw: string): z.infer<typeof ModelOutputSchema> {
  const parsed = ModelOutputSchema.safeParse(extractJsonObject(raw));
  if (!parsed.success) {
    throw new AiSuggestOutputError('AI returned a suggestion response with an invalid shape');
  }
  return parsed.data;
}

/**
 * Re-anchors model-provided ranges against the actual text and drops no-ops,
 * unfindable quotes, and overlapping ranges. Offsets returned by this function
 * are absolute within the full document plain text (input.offset added).
 */
export function normalizeSuggestions(
  output: z.infer<typeof ModelOutputSchema>,
  input: Pick<AiSuggestRequest, 'text' | 'offset'>,
): AiSuggestion[] {
  const { text, offset } = input;
  const accepted: AiSuggestion[] = [];

  for (const item of output.suggestions) {
    const original = item.original;
    if (original.length === 0 || item.replacement === original) continue;

    let from = -1;
    if (
      item.from < item.to &&
      item.to <= text.length &&
      text.slice(item.from, item.to) === original
    ) {
      from = item.from;
    } else {
      from = text.indexOf(original);
    }
    if (from === -1) continue;

    const docFrom = offset + from;
    const docTo = docFrom + original.length;
    if (accepted.some((existing) => docFrom < existing.to && docTo > existing.from)) continue;

    accepted.push({
      id: `${item.category}-${docFrom}-${docTo}`,
      from: docFrom,
      to: docTo,
      original,
      replacement: item.replacement,
      category: item.category,
      explanation: item.explanation.trim().slice(0, 240),
    });
    if (accepted.length >= MAX_SUGGESTIONS) break;
  }

  return accepted.sort((a, b) => a.from - b.from);
}

export interface GenerateSuggestionsRuntime {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Runs one structured suggestion pass using the configured AI role and model. */
export async function generateSuggestions(
  input: AiSuggestRequest,
  runtime: GenerateSuggestionsRuntime = {},
): Promise<AiSuggestResponse> {
  const result = await streamChat(
    input.role,
    buildSuggestMessages(input),
    { onDelta: () => {}, signal: runtime.signal },
    { reasoning: false, timeoutMs: runtime.timeoutMs },
  );
  const suggestions = normalizeSuggestions(parseOutput(result.text), input);
  return {
    suggestions,
    model: result.model,
    fallback: result.fallback,
  };
}
