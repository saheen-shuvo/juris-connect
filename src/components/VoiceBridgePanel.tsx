import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mic,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { requestAiJson } from '../lib/aiClient';
import type { Lang } from '../lib/i18n';
import {
  MAX_INLINE_AUDIO_BYTES,
  validateFileForCaseStorage,
} from '../lib/storageValidation';
import type { VoiceIntakeResult } from '../types/legalbd';

export interface VoiceBridgeApplyPayload {
  originalTranscript: string;
  editableText: string;
  audioFile: File | null;
  attachAudio: boolean;
  detectedLanguage: string;
  confidence: VoiceIntakeResult['confidence'];
}

interface VoiceBridgePanelProps {
  lang: Lang;
  onApplyVoiceTranscript: (payload: VoiceBridgeApplyPayload) => void;
  resetTrigger?: number;
}

const DIALECT_HINTS = [
  'Auto-detect',
  'Standard Bangla (বাংলা)',
  'Chittagonian (চাঁটগাঁইয়া)',
  'Sylheti (সিলেটি)',
  'Chakma (চাকমা)',
  'Marma (মারমা)',
  'English',
] as const;

function inferAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.webm')) return 'audio/webm';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.flac')) return 'audio/flac';
  return '';
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((c) => MediaRecorder.isTypeSupported(c)) || '';
}

function formatSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VoiceBridgePanel: React.FC<VoiceBridgePanelProps> = ({
  lang,
  onApplyVoiceTranscript,
  resetTrigger,
}) => {
  const [dialectHint, setDialectHint] = useState<string>('Auto-detect');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string>('');
  const [attachAudio, setAttachAudio] = useState(true);

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<VoiceIntakeResult | null>(null);
  const [editableNormalized, setEditableNormalized] = useState('');
  const [showRawTranscript, setShowRawTranscript] = useState(false);
  const [appliedNotice, setAppliedNotice] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  const stopStreamTracks = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onerror = null;
        mediaRecorderRef.current.onstop = null;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore recorder stop errors during unmount
        }
      }
      stopStreamTracks();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) {
        URL.revokeObjectURL(audioPreviewUrl);
      }
    };
  }, [audioPreviewUrl]);

  const setNewAudioFile = (file: File | null) => {
    if (audioPreviewUrl) {
      URL.revokeObjectURL(audioPreviewUrl);
    }
    setAudioFile(file);
    setAudioPreviewUrl(file ? URL.createObjectURL(file) : '');
    setResult(null);
    setEditableNormalized('');
    setAppliedNotice('');
    setError('');
    if (!file) {
      setRecordingSeconds(0);
    }
  };

  useEffect(() => {
    if (resetTrigger && resetTrigger > 0) {
      setNewAudioFile(null);
      setShowRawTranscript(false);
    }
  }, [resetTrigger]);

  const handleStartRecording = async () => {
    setError('');
    setAppliedNotice('');
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        'Microphone recording is not supported in this browser. Please upload an audio file or type your complaint below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredMime = pickSupportedRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        stopStreamTracks();
        if (!isMountedRef.current) return;
        setIsRecording(false);
        setError('Microphone recording encountered an error. You can upload an audio file or type below.');
      };

      recorder.onstop = () => {
        stopStreamTracks();
        if (!isMountedRef.current) return;
        setIsRecording(false);
        const rawMime = recorder.mimeType || preferredMime || 'audio/webm';
        const cleanMime = rawMime.split(';')[0].trim() || 'audio/webm';
        const ext = cleanMime.includes('mp4')
          ? 'm4a'
          : cleanMime.includes('ogg')
            ? 'ogg'
            : cleanMime.includes('wav')
              ? 'wav'
              : 'webm';
        const blob = new Blob(chunksRef.current, { type: cleanMime });
        if (blob.size < 200) {
          setError('Recorded audio was too short or empty. Please try speaking again.');
          return;
        }
        const recordedFile = new File([blob], `voicebridge-intake-${Date.now()}.${ext}`, {
          type: cleanMime,
        });
        setNewAudioFile(recordedFile);
      };

      mediaRecorderRef.current = recorder;
      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev + 1 >= 180) {
            recorder.stop();
            return 180;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      stopStreamTracks();
      setIsRecording(false);
      const msg = err instanceof Error ? err.message : String(err);
      if (/permission|denied|notallowed/i.test(msg)) {
        setError(
          'Microphone permission was denied. Allow microphone access in your browser, upload an audio file, or type your complaint directly below.'
        );
      } else {
        setError(`Could not access microphone (${msg}). Use audio upload or text input instead.`);
      }
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopStreamTracks();
      setIsRecording(false);
    }
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    const validation = await validateFileForCaseStorage(file, 'audio');
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    const normalizedFile =
      file.type === validation.mimeType
        ? file
        : new File([file], file.name, { type: validation.mimeType });
    setNewAudioFile(normalizedFile);
  };

  const handleTranscribeAudio = async () => {
    if (!audioFile || processing || isRecording) return;
    setError('');
    setAppliedNotice('');
    if (audioFile.size > MAX_INLINE_AUDIO_BYTES) {
      setError(
        'Audio file exceeds ~4.2 MB inline AI transcription limit. Keep recordings under 3 minutes or type your statement below.'
      );
      return;
    }

    setProcessing(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result || '');
          resolve(raw.includes(',') ? raw.split(',')[1] : raw);
        };
        reader.onerror = () => reject(new Error('Failed to read audio file.'));
        reader.readAsDataURL(audioFile);
      });

      const parsed = await requestAiJson<VoiceIntakeResult>('/api/ai/voice-intake', {
        body: {
          mimeType: inferAudioMimeType(audioFile) || 'audio/webm',
          base64Data,
          dialectHint,
          language: lang,
        },
        fallbackError: 'VoiceBridge audio processing failed.',
      });
      if (!isMountedRef.current) return;
      const isPlaceholderTranscript = /^\[(unclear|no speech detected|silence)\]$/i.test(
        (parsed.transcript || '').trim()
      );
      setResult(parsed);
      setEditableNormalized(
        parsed.normalizedStatement?.trim() ||
          (!isPlaceholderTranscript ? parsed.transcript?.trim() || '' : '')
      );
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to reach VoiceBridge service.');
    } finally {
      if (isMountedRef.current) {
        setProcessing(false);
      }
    }
  };

  const handleApplyToForm = () => {
    if (!result) return;
    const candidate = (editableNormalized || result.normalizedStatement || '').trim();
    const fallbackTranscript = /^\[(unclear|no speech detected|silence)\]$/i.test(
      (result.transcript || '').trim()
    )
      ? ''
      : (result.transcript || '').trim();
    const textToApply = candidate || fallbackTranscript;
    if (!textToApply) {
      setError(
        'No intelligible speech was transcribed. Please type or edit your statement above before applying to the form.'
      );
      return;
    }
    onApplyVoiceTranscript({
      originalTranscript: result.transcript || textToApply,
      editableText: textToApply,
      audioFile,
      attachAudio,
      detectedLanguage: result.detectedLanguage,
      confidence: result.confidence,
    });
    setAppliedNotice('Applied to complaint form below. Please review and confirm before submitting.');
  };

  return (
    <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-[#059669]" />
          <div>
            <p className="text-xs font-bold text-[#0A2E23] dark:text-white">
              VoiceBridge — Multilingual Voice Intake (Optional)
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/75">
              Speak in Standard Bangla, English, or regional dialects (Chittagonian, Sylheti, Chakma, Marma) — always review &amp; edit before submitting.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
        <div>
          <label className="block text-[11px] font-medium text-[#426357] dark:text-emerald-100/80 mb-1">
            Spoken Language / Dialect Hint
          </label>
          <select
            value={dialectHint}
            onChange={(e) => setDialectHint(e.target.value)}
            disabled={isRecording || processing}
            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white focus:outline-none focus:border-[#059669]"
          >
            {DIALECT_HINTS.map((hint) => (
              <option key={hint} value={hint}>
                {hint}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 sm:pt-4">
          {!isRecording ? (
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={processing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Record Voice</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStopRecording}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop ({formatSeconds(recordingSeconds)})</span>
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A2E23] dark:text-white bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] hover:border-[#059669] rounded-lg cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[#059669]" />
            <span>Upload Audio</span>
            <input
              type="file"
              accept=".webm,.wav,.mp3,.m4a,.mp4,.ogg,.aac,.flac,audio/webm,audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/aac,audio/flac"
              onChange={handleAudioFileUpload}
              disabled={isRecording || processing}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {isRecording && (
        <p className="text-[11px] font-medium text-[#B91C1C] dark:text-rose-300 flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-[#DC2626] animate-pulse" />
          Listening via microphone ({formatSeconds(recordingSeconds)} / 03:00 max)... Speak clearly near mic.
        </p>
      )}

      {audioFile && (
        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#0A2E23] dark:text-white truncate">
              {audioFile.name} ({Math.max(1, Math.round(audioFile.size / 1024))} KB)
            </span>
            <button
              type="button"
              onClick={() => setNewAudioFile(null)}
              className="inline-flex items-center gap-1 text-[11px] text-[#B91C1C] hover:underline shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Clear Audio
            </button>
          </div>

          {audioPreviewUrl && <audio controls src={audioPreviewUrl} className="w-full h-8" />}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-[11px] text-[#426357] dark:text-emerald-100/80 cursor-pointer">
              <input
                type="checkbox"
                checked={attachAudio}
                onChange={(e) => setAttachAudio(e.target.checked)}
                className="accent-[#059669]"
              />
              <span>Attach voice recording to case file (Firebase Storage)</span>
            </label>

            <button
              type="button"
              onClick={handleTranscribeAudio}
              disabled={processing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 border border-amber-200 dark:border-amber-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {processing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{processing ? 'Transcribing Audio...' : 'Transcribe with VoiceBridge AI'}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
          <span>{error}</span>
          {audioFile && (
            <button
              type="button"
              onClick={handleTranscribeAudio}
              className="inline-flex items-center gap-1 font-semibold underline shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Retry
            </button>
          )}
        </div>
      )}

      {result && (
        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#0A2E23] dark:text-white">
              Detected: {result.detectedLanguage}
            </span>
            <span
              className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded ${
                result.confidence === 'High'
                  ? 'bg-emerald-50 text-[#059669] dark:bg-emerald-950/50 dark:text-[#6EE7B7]'
                  : 'bg-amber-50 text-[#B45309] dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              Confidence: {result.confidence}
            </span>
          </div>

          {(result.needsHumanReview || result.limitationNote) && (
            <div className="flex items-start gap-2 text-[11px] text-[#92400E] dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{result.limitationNote}</span>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#426357] dark:text-emerald-100/80 mb-1">
              Editable Statement from Audio (Please verify accuracy before applying)
            </label>
            <textarea
              rows={3}
              value={editableNormalized}
              onChange={(e) => setEditableNormalized(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white focus:outline-none focus:border-[#059669]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowRawTranscript((prev) => !prev)}
              className="text-[11px] font-medium text-[#547A6C] dark:text-emerald-200/80 underline cursor-pointer"
            >
              {showRawTranscript ? 'Hide Verbatim Transcript' : 'View Verbatim Transcript'}
            </button>

            <button
              type="button"
              onClick={handleApplyToForm}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Use in Complaint Form (Review Below)</span>
            </button>
          </div>

          {showRawTranscript && (
            <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg p-2.5 text-[11px] text-[#426357] dark:text-emerald-100/80">
              <p className="font-semibold text-[#0A2E23] dark:text-white mb-0.5">
                Preserved Verbatim Voice Transcript:
              </p>
              <p className="whitespace-pre-wrap">{result.transcript}</p>
            </div>
          )}

          {appliedNotice && (
            <p className="text-[11px] font-medium text-[#059669] dark:text-[#6EE7B7]">
              {appliedNotice}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
