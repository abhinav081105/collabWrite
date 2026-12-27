import { Router, type Response } from 'express';
import {
  AiCompleteRequestSchema,
  AiCompleteResponseSchema,
  AiRewriteRequestSchema,
  AiRewriteResponseSchema,
  AiStreamRequestSchema,
  AiSuggestRequestSchema,
  AiSuggestResponseSchema,
  AiVoiceRequestSchema,
  AiVoiceResponseSchema,
  type AiStreamEvent,
} from '@collabwrite/shared';
import { aiConfig } from '../config/env.js';
import {
  AiConfigError,
  AiStreamInterruptedError,
  AiUpstreamError,
  streamChat,
} from '../ai/openrouter.js';
import { AiSuggestOutputError, generateSuggestions } from '../ai/suggest.js';
import { completeText, rewriteText, transcribeVoice } from '../ai/actions.js';

function respondStructuredAiError(res: Response, error: unknown): void {
  if (error instanceof AiConfigError) {
    res.status(400).json({ error: error.message, code: error.code });
  } else if (error instanceof AiSuggestOutputError) {
    res.status(502).json({ error: error.message, code: error.code });
  } else if (error instanceof AiUpstreamError) {
    res.status(error.status ?? 502).json({
      error: error.message,
      code: error.code,
      model: error.model,
      retryable: error.retryable,
    });
  } else {
    res.status(502).json({ error: 'AI request failed', code: 'unknown' });
  }
}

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

  router.post('/suggest', async (req, res) => {
    if (!aiConfig.enabled) {
      res.status(503).json({ error: 'AI is disabled' });
      return;
    }

    const parsed = AiSuggestRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI suggestion request', details: parsed.error.issues });
      return;
    }

    const controller = new AbortController();
    const onClose = (): void => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);

    try {
      const result = await generateSuggestions(parsed.data, { signal: controller.signal });
      if (!res.writableEnded) res.json(AiSuggestResponseSchema.parse(result));
    } catch (error) {
      if (!controller.signal.aborted) respondStructuredAiError(res, error);
    } finally {
      res.off('close', onClose);
    }
  });

  router.post('/rewrite', async (req, res) => {
    if (!aiConfig.enabled) {
      res.status(503).json({ error: 'AI is disabled' });
      return;
    }
    const parsed = AiRewriteRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI rewrite request', details: parsed.error.issues });
      return;
    }
    const controller = new AbortController();
    const onClose = (): void => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);
    try {
      const result = await rewriteText(parsed.data, { signal: controller.signal });
      if (!res.writableEnded) res.json(AiRewriteResponseSchema.parse(result));
    } catch (error) {
      if (!controller.signal.aborted) respondStructuredAiError(res, error);
    } finally {
      res.off('close', onClose);
    }
  });

  router.post('/complete', async (req, res) => {
    if (!aiConfig.enabled) {
      res.status(503).json({ error: 'AI is disabled' });
      return;
    }
    const parsed = AiCompleteRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI completion request', details: parsed.error.issues });
      return;
    }
    const controller = new AbortController();
    const onClose = (): void => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);
    try {
      const result = await completeText(parsed.data, { signal: controller.signal });
      if (!res.writableEnded) res.json(AiCompleteResponseSchema.parse(result));
    } catch (error) {
      if (!controller.signal.aborted) respondStructuredAiError(res, error);
    } finally {
      res.off('close', onClose);
    }
  });

  router.post('/voice', async (req, res) => {
    if (!aiConfig.enabled) {
      res.status(503).json({ error: 'AI is disabled' });
      return;
    }
    const parsed = AiVoiceRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI voice request', details: parsed.error.issues });
      return;
    }
    const controller = new AbortController();
    const onClose = (): void => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);
    try {
      const result = await transcribeVoice(parsed.data, { signal: controller.signal });
      if (!res.writableEnded) res.json(AiVoiceResponseSchema.parse(result));
    } catch (error) {
      if (!controller.signal.aborted) respondStructuredAiError(res, error);
    } finally {
      res.off('close', onClose);
    }
  });

  return router;
}
