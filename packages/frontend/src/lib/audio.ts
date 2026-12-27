import type { AiVoiceRequest } from '@collabwrite/shared';

export type RecordableAudioFormat = Exclude<AiVoiceRequest['format'], 'flac'>;

const MIME_FORMATS: Array<{ mime: string; format: RecordableAudioFormat }> = [
  { mime: 'audio/webm;codecs=opus', format: 'webm' },
  { mime: 'audio/webm', format: 'webm' },
  { mime: 'audio/ogg;codecs=opus', format: 'ogg' },
  { mime: 'audio/mp4', format: 'm4a' },
  { mime: 'audio/wav', format: 'wav' },
];

/** Returns the best recording MIME type supported by this browser. */
export function selectRecordingMimeType(): { mimeType?: string; format: RecordableAudioFormat } {
  if (typeof MediaRecorder === 'undefined') {
    return { format: 'webm' };
  }
  for (const candidate of MIME_FORMATS) {
    if (MediaRecorder.isTypeSupported(candidate.mime)) {
      return { mimeType: candidate.mime, format: candidate.format };
    }
  }
  return { format: 'webm' };
}

/** Encodes a Blob as raw base64 for `input_audio.data`. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
