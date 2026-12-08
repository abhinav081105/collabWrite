import {
  AiStreamEventSchema,
  type AiChatMessage,
  type AiChatRole,
  type AiStreamEvent,
} from '@collabwrite/shared';

export interface StreamAiOptions {
  apiUrl: string;
  role: AiChatRole;
  messages: AiChatMessage[];
  onEvent: (event: AiStreamEvent) => void;
  signal?: AbortSignal;
}

/**
 * Calls the backend `/ai/stream` SSE endpoint and forwards each event to
 * `onEvent`. Rejects if the response is not ok; individual error frames are
 * delivered as `{ type: 'error' }` events.
 */
export async function streamAi(options: StreamAiOptions): Promise<void> {
  const response = await fetch(`${options.apiUrl}/ai/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: options.role, messages: options.messages }),
    signal: options.signal,
  });

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '');
    throw new Error(`AI request failed (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handleFrame = (rawFrame: string): void => {
    for (const rawLine of rawFrame.split('\n')) {
      const line = rawLine.trim();
      if (line.length === 0 || line.startsWith(':')) continue;
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload.length === 0) continue;

      let json: unknown;
      try {
        json = JSON.parse(payload);
      } catch {
        continue;
      }
      const parsed = AiStreamEventSchema.safeParse(json);
      if (parsed.success) options.onEvent(parsed.data);
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      handleFrame(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim().length > 0) handleFrame(buffer);
}
