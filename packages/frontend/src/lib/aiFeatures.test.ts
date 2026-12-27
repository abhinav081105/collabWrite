import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestComplete, requestRewrite, requestVoice } from './aiFeatures';

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AI feature clients', () => {
  it('requests and validates a rewrite', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ text: 'Shortened text.', model: 'nvidia/nemotron-3.5-lightning:free' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await requestRewrite('http://localhost:3001', {
      action: 'shorten',
      text: 'A much longer sentence.',
      role: 'quick-edit',
    });

    expect(result.text).toBe('Shortened text.');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://localhost:3001/ai/rewrite');
  });

  it('requests and validates a ghost completion', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ text: 'and continued smoothly.', model: 'nvidia/nemotron-3.5-lightning:free' }),
      ),
    );
    const result = await requestComplete('http://localhost:3001', {
      text: 'The story began',
      maxTokens: 48,
    });
    expect(result.text).toBe('and continued smoothly.');
  });

  it('requests and validates voice transcription', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          transcript: 'Add a summary',
          intent: 'command',
          instruction: 'add a summary',
          model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
        }),
      ),
    );
    const result = await requestVoice('http://localhost:3001', { audio: 'UklGRg==', format: 'webm' });
    expect(result).toMatchObject({ intent: 'command', instruction: 'add a summary' });
  });

  it('includes HTTP status in error messages', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'nope' }, 402)));
    await expect(
      requestVoice('http://localhost:3001', { audio: 'UklGRg==', format: 'webm' }),
    ).rejects.toThrow('AI request failed (402)');
  });
});
