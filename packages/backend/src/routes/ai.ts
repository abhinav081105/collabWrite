import { Router } from 'express';
import { AiStreamRequestSchema, type AiStreamEvent } from '@collabwrite/shared';
import { aiConfig } from '../config/env.js';
import {
  AiConfigError,
  AiStreamInterruptedError,
  AiUpstreamError,
  streamChat,
} from '../ai/openrouter.js';

function toErrorEvent(error: unknown): AiStreamEvent {
  if (error instanceof AiStreamInterruptedError) {
    return {
      type: 'error',
      message: error.message,
      code: error.code,
      model: error.model,
      retryable: true,
    };
  }
  if (error instanceof AiUpstreamError) {
    return {
      type: 'error',
      message: error.message,
      code: error.code,
      model: error.model,
      retryable: error.retryable,
    };
  }
  if (error instanceof AiConfigError) {
    return { type: 'error', message: error.message, code: 'config_error', retryable: false };
  }
  return {
    type: 'error',
    message: error instanceof Error ? error.message : 'AI request failed',
    code: 'unknown',
    retryable: false,
  };
}

export function createAiRouter(): Router {
  const router = Router();

  router.post('/stream', async (req, res) => {
    if (!aiConfig.enabled) {
      res.status(503).json({ error: 'AI is disabled' });
      return;
    }

    const parsed = AiStreamRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI request', details: parsed.error.issues });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const send = (event: AiStreamEvent): void => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    const controller = new AbortController();
    const onClose = (): void => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);

    try {
      const result = await streamChat(parsed.data.role, parsed.data.messages, {
        onDelta: (text) => send({ type: 'delta', text }),
        onReasoning: (text) => send({ type: 'reasoning', text }),
        signal: controller.signal,
      });
      send({ type: 'done', text: result.text, model: result.model, fallback: result.fallback });
    } catch (error) {
      if (!controller.signal.aborted) send(toErrorEvent(error));
    } finally {
      res.off('close', onClose);
      res.end();
    }
  });

  return router;
}
