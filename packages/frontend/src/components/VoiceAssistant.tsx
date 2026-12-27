import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Check, Loader2, Mic, Send, Square, X } from 'lucide-react';
import type { AiVoiceRequest, AiVoiceResponse } from '@collabwrite/shared';
import { requestVoice } from '../lib/aiFeatures';
import { blobToBase64, selectRecordingMimeType } from '../lib/audio';

export interface VoiceAssistantProps {
  editor: Editor;
  apiUrl: string;
  onClose: () => void;
  onRunCommand: (instruction: string) => void;
}

interface SpeechAlternative {
  transcript: string;
}
interface SpeechResult {
  isFinal: boolean;
  0: SpeechAlternative;
}
interface BrowserRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type RecognitionConstructor = new () => BrowserRecognition;

function getBrowserRecognition(): RecognitionConstructor | null {
  const global = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return global.SpeechRecognition ?? global.webkitSpeechRecognition ?? null;
}

type Status = 'idle' | 'recording' | 'dictating' | 'processing' | 'done' | 'error';

export function VoiceAssistant({ editor, apiUrl, onClose, onRunCommand }: VoiceAssistantProps) {
  const [status, setStatus] = useState<Status>('idle');
  const [seconds, setSeconds] = useState(0);
  const [result, setResult] = useState<AiVoiceResponse | null>(null);
  const [browserTranscript, setBrowserTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [needsCredits, setNeedsCredits] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<BrowserRecognition | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const finalTranscriptRef = useRef('');

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
      recognitionRef.current?.stop();
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      stopTracks();
    };
  }, [stopTracks]);

  useEffect(() => {
    if (status !== 'recording' && status !== 'dictating') return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [status]);

  const sendAudio = useCallback(
    async (blob: Blob, format: Exclude<AiVoiceRequest['format'], 'flac'>) => {
      if (blob.size === 0) {
        setStatus('error');
        setError('No audio was recorded. Please try again.');
        return;
      }
      setStatus('processing');
      setError(null);
      setNeedsCredits(false);
      const controller = new AbortController();
      controllerRef.current = controller;
      try {
        const audio = await blobToBase64(blob);
        const response = await requestVoice(apiUrl, { audio, format }, controller.signal);
        setResult(response);
        setStatus('done');
      } catch (cause: unknown) {
        if (controller.signal.aborted) return;
        const message = cause instanceof Error ? cause.message : 'Voice transcription failed';
        setError(message);
        setNeedsCredits(message.includes('(402)'));
        setStatus('error');
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [apiUrl],
  );

  const startRecording = useCallback(async () => {
    setError(null);
    setResult(null);
    setNeedsCredits(false);
    setSeconds(0);
    chunksRef.current = [];
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatus('error');
      setError('Audio recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const { mimeType, format } = selectRecordingMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        stopTracks();
        void sendAudio(blob, format);
      };
      recorder.start();
      setStatus('recording');
    } catch {
      stopTracks();
      setStatus('error');
      setError('Microphone access was denied. Enable it in your browser settings and try again.');
    }
  }, [sendAudio, stopTracks]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }, []);

  const startBrowserDictation = useCallback(() => {
    const Recognition = getBrowserRecognition();
    if (!Recognition) {
      setError('Browser speech dictation is unavailable in this browser.');
      return;
    }
    setError(null);
    setNeedsCredits(false);
    setResult(null);
    setBrowserTranscript('');
    finalTranscriptRef.current = '';
    setSeconds(0);
    try {
      const recognition = new Recognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = (event) => {
        let final = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item?.isFinal) final += item[0]?.transcript ?? '';
        }
        finalTranscriptRef.current = final;
        const interim = event.results[event.results.length - 1];
        setBrowserTranscript(final + (interim && !interim.isFinal ? (interim[0]?.transcript ?? '') : ''));
      };
      recognition.onerror = (event) => {
        recognitionRef.current = null;
        setStatus('error');
        setError(`Browser speech recognition failed: ${event.error}`);
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setStatus('done');
      };
      recognitionRef.current = recognition;
      recognition.start();
      setStatus('dictating');
    } catch {
      setStatus('error');
      setError('Could not start browser speech dictation.');
    }
  }, []);

  const stopBrowserDictation = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  const transcript = result?.transcript || browserTranscript;
  const isCommand = result?.intent === 'command' && Boolean(result.instruction);

  const insertTranscript = () => {
    if (!transcript.trim()) return;
    editor.chain().focus().insertContent(transcript).run();
    onClose();
  };

  const runCommand = () => {
    if (!result?.instruction) return;
    onRunCommand(result.instruction);
    onClose();
  };

  const recognitionAvailable = getBrowserRecognition() !== null;

  return (
    <div
      role="dialog"
      aria-label="Voice assistant"
      className="fixed bottom-12 right-4 z-50 w-80 rounded-lg border border-indigo-200 bg-white p-3 shadow-lg"
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
        <Mic className="h-3.5 w-3.5" /> Voice assistant
        <span className="ml-auto font-normal text-slate-400">Nemotron 3 Nano Omni</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close voice assistant"
          className="text-slate-400 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {(status === 'idle' || status === 'error' || status === 'done') && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void startRecording()}
            className="inline-flex items-center justify-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Mic className="h-3.5 w-3.5" /> Record voice
          </button>
          {recognitionAvailable && (
            <button
              type="button"
              onClick={startBrowserDictation}
              className="rounded border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Browser dictation (no credits)
            </button>
          )}
        </div>
      )}

      {(status === 'recording' || status === 'dictating') && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between rounded bg-rose-50 px-2.5 py-2 text-xs text-rose-700">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
              {status === 'recording' ? 'Recording…' : 'Listening…'} {seconds}s
            </span>
            <button
              type="button"
              onClick={status === 'recording' ? stopRecording : stopBrowserDictation}
              className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-1 font-medium text-white hover:bg-rose-500"
            >
              <Square className="h-3 w-3" /> Stop
            </button>
          </div>
          {browserTranscript && (
            <p className="text-xs text-slate-600">{browserTranscript}</p>
          )}
        </div>
      )}

      {status === 'processing' && (
        <p className="flex items-center gap-2 py-3 text-xs text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Transcribing with Nemotron 3 Nano Omni…
        </p>
      )}

      {error && (
        <div className="mt-2 rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700">
          <p>{error}</p>
          {needsCredits && (
            <p className="mt-1 text-rose-600">
              Free models still require a $0.50 OpenRouter credit balance for audio input. Add credits
              in OpenRouter settings, or use browser dictation above.
            </p>
          )}
        </div>
      )}

      {status === 'done' && transcript && (
        <div className="mt-2 border-t border-slate-100 pt-2">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-indigo-600">
            {isCommand ? 'Command' : 'Dictation'}
            {result?.model && <span className="ml-auto font-normal text-slate-400">{result.model}</span>}
          </div>
          {isCommand && (
            <p className="mb-2 rounded bg-indigo-50 p-2 text-xs text-indigo-800">
              {result.instruction}
            </p>
          )}
          <p className="max-h-32 overflow-y-auto whitespace-pre-wrap text-sm text-slate-800">
            {transcript}
          </p>
          <div className="mt-2 flex items-center gap-2">
            {isCommand ? (
              <button
                type="button"
                onClick={runCommand}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-500"
              >
                <Send className="h-3.5 w-3.5" /> Run in AI assistant
              </button>
            ) : (
              <button
                type="button"
                onClick={insertTranscript}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-500"
              >
                <Check className="h-3.5 w-3.5" /> Insert at cursor
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setBrowserTranscript('');
                setError(null);
                setStatus('idle');
              }}
              className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
