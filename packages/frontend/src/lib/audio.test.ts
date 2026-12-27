import { describe, expect, it } from 'vitest';
import { blobToBase64, selectRecordingMimeType } from './audio';

describe('audio helpers', () => {
  it('encodes a blob as base64', async () => {
    const encoded = await blobToBase64(new Blob([new Uint8Array([72, 101, 108, 108, 111])]));
    expect(encoded).toBe('SGVsbG8=');
  });

  it('returns a supported recording format', () => {
    const selected = selectRecordingMimeType();
    expect(['wav', 'webm', 'ogg', 'm4a']).toContain(selected.format);
  });
});
