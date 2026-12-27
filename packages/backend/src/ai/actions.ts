import { z } from 'zod';
import type {
  AiCompleteRequest,
  AiCompleteResponse,
  AiRewriteRequest,
  AiRewriteResponse,
  AiVoiceRequest,
  AiVoiceResponse,
} from '@collabwrite/shared';
import { AiSuggestOutputError, extractJsonObject } from './suggest.js';
import { streamChat, type OpenAIChatMessage, type StreamChatRuntime } from './openrouter.js';
import { buildCompleteMessages, buildRewriteMessages, VOICE_SYSTEM_PROMPT } from './prompts.js';

export interface ActionRuntime {
  signal?: AbortSignal;
  timeoutMs?: number;
}

function cleanContinuation(text: string, before?: string): string {
  const cleaned = text
    .trim()
    .replace(/^```(?:markdown|md|text)?\s*/i, '')
    .replace(/\s*```$/, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
  if (!before) return cleaned;

  // Small models sometimes echo the tail of the prompt; strip that overlap.
  const tail = before.slice(-160);
  const max = Math.min(tail.length, cleaned.length);
  for (let len = max; len >= 3; len -= 1) {
    const prefix = cleaned.slice(0, len);
    if (prefix.toLowerCase() !== tail.slice(tail.length - len).toLowerCase()) continue;
    const rest = cleaned.slice(len);
    if (rest.length === 0 || /^[\s,;:.!?—-]/.test(rest)) {
      return rest.replace(/^[\s,;:.!?—-]+/, '').trim();
    }
  }
  return cleaned;
}

/** Selection quick action backed by the fast model. */
export async function rewriteText(
  input: AiRewriteRequest,
  runtime: ActionRuntime = {},
): Promise<AiRewriteResponse> {
  const result = await streamChat(
    input.role,
    buildRewriteMessages(input),
    { onDelta: () => {}, signal: runtime.signal },
    { reasoning: false, timeoutMs: runtime.timeoutMs },
  );
  return { text: result.text.trim(), model: result.model, fallback: result.fallback };
}

/** Short inline continuation for ghost text. */
export async function completeText(
  input: AiCompleteRequest,
  runtime: ActionRuntime = {},
): Promise<AiCompleteResponse> {
  const result = await streamChat(
    input.role,
    buildCompleteMessages(input),
    { onDelta: () => {}, signal: runtime.signal },
    { reasoning: false, maxTokens: input.maxTokens, timeoutMs: runtime.timeoutMs },
  );
  return {
    text: cleanContinuation(result.text, input.text),
    model: result.model,
    fallback: result.fallback,
  };
}

const VoiceOutputSchema = z.object({
  transcript: z.string().default(''),
  intent: z.enum(['dictate', 'command']).default('dictate'),
  instruction: z.string().optional(),
});

/** Transcribes audio and classifies dictate vs. command via the Omni model. */
export async function transcribeVoice(
  input: AiVoiceRequest,
  runtime: ActionRuntime = {},
): Promise<AiVoiceResponse> {
  const content: Array<
    | { type: 'text'; text: string }
    | { type: 'input_audio'; input_audio: { data: string; format: string } }
  > = [{ type: 'text', text: 'Transcribe this audio and classify the intent as JSON.' }];
  if (input.instruction) {
    content.push({ type: 'text', text: `Additional hint: ${input.instruction}` });
  }
  content.push({ type: 'input_audio', input_audio: { data: input.audio, format: input.format } });

  const messages: OpenAIChatMessage[] = [
    { role: 'system', content: VOICE_SYSTEM_PROMPT },
    { role: 'user', content },
  ];
  const result = await streamChat(
    'voice',
    messages,
    { onDelta: () => {}, signal: runtime.signal },
    { reasoning: false, maxTokens: 512, timeoutMs: runtime.timeoutMs },
  );
  const parsed = VoiceOutputSchema.safeParse(extractJsonObject(result.text));
  if (!parsed.success) {
    throw new AiSuggestOutputError('AI returned a voice response with an invalid shape');
  }
  return {
    transcript: parsed.data.transcript.trim(),
    intent: parsed.data.intent,
    instruction: parsed.data.instruction?.trim() || undefined,
    model: result.model,
    fallback: result.fallback,
  };
}
