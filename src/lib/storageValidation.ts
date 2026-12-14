export const MAX_STORAGE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB (matches storage.rules)
export const MAX_INLINE_OCR_BYTES = Math.floor(3.2 * 1024 * 1024); // ~3.2 MB inline Gemini OCR limit
export const MAX_INLINE_AUDIO_BYTES = Math.floor(4.2 * 1024 * 1024); // ~4.2 MB inline VoiceBridge limit

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
  'audio/m4a',
  'audio/x-m4a',
] as const;

export const ALLOWED_STORAGE_MIME_TYPES = [
  ...ALLOWED_DOCUMENT_MIME_TYPES,
  ...ALLOWED_AUDIO_MIME_TYPES,
] as const;

const DOCUMENT_MIME_SET = new Set<string>(ALLOWED_DOCUMENT_MIME_TYPES);
const AUDIO_MIME_SET = new Set<string>(ALLOWED_AUDIO_MIME_TYPES);
const STORAGE_MIME_SET = new Set<string>(ALLOWED_STORAGE_MIME_TYPES);

const EXTENSION_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webm': 'audio/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

export function normalizeMimeType(rawMime: string | undefined | null): string {
  return String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

export function isAllowedStorageMimeType(
  rawMime: string | undefined | null,
  scope: 'document' | 'audio' | 'all' = 'all'
): boolean {
  const mime = normalizeMimeType(rawMime);
  if (!mime) return false;
  if (scope === 'document') return DOCUMENT_MIME_SET.has(mime);
  if (scope === 'audio') return AUDIO_MIME_SET.has(mime);
  return STORAGE_MIME_SET.has(mime);
}

export function resolveAllowedStorageMimeType(
  file: { name: string; type?: string | null },
  scope: 'document' | 'audio' | 'all' = 'all'
): string | null {
  const normalized = normalizeMimeType(file.type);
  if (normalized) {
    return isAllowedStorageMimeType(normalized, scope) ? normalized : null;
  }

  const lower = String(file.name || '').trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return null;
  const ext = lower.slice(dotIdx);
  const inferred = EXTENSION_TO_MIME[ext];
  if (!inferred) return null;
  return isAllowedStorageMimeType(inferred, scope) ? inferred : null;
}

export function sanitizeStorageFileName(fileName: string): string {
  const cleaned = String(fileName || 'evidence')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^_+/, '')
    .slice(0, 140);
  return cleaned || 'evidence_file';
}

function startsWithAscii(bytes: Uint8Array, text: string, offset = 0): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function hasDangerousTextSignature(bytes: Uint8Array): boolean {
  const headLen = Math.min(bytes.length, 64);
  if (headLen >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) return true; // Windows MZ PE
  if (headLen >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return true; // ELF
  }
  let headStr = '';
  for (let i = 0; i < headLen; i++) {
    headStr += String.fromCharCode(bytes[i]);
  }
  const trimmed = headStr.replace(/^\uFEFF/, '').trimStart().toLowerCase();
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<script') ||
    trimmed.startsWith('<svg') ||
    trimmed.startsWith('<?xml')
  );
}

export function verifyBufferMagicBytes(bytes: Uint8Array, expectedMime: string): boolean {
  const mime = normalizeMimeType(expectedMime);
  if (!bytes || bytes.length < 4) return false;
  if (hasDangerousTextSignature(bytes)) return false;

  if (mime === 'application/pdf') {
    for (let i = 0; i <= Math.min(8, bytes.length - 4); i++) {
      if (startsWithAscii(bytes, '%PDF', i)) return true;
    }
    return false;
  }

  if (mime === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (mime === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mime === 'image/webp') {
    return (
      bytes.length >= 12 &&
      startsWithAscii(bytes, 'RIFF', 0) &&
      startsWithAscii(bytes, 'WEBP', 8)
    );
  }

  if (mime === 'audio/wav' || mime === 'audio/x-wav') {
    return (
      bytes.length >= 12 &&
      startsWithAscii(bytes, 'RIFF', 0) &&
      startsWithAscii(bytes, 'WAVE', 8)
    );
  }

  if (mime === 'audio/ogg') {
    return startsWithAscii(bytes, 'OggS', 0);
  }

  if (mime === 'audio/flac') {
    return startsWithAscii(bytes, 'fLaC', 0);
  }

  if (mime === 'audio/webm') {
    return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }

  if (mime === 'audio/mp4' || mime === 'audio/m4a' || mime === 'audio/x-m4a') {
    return bytes.length >= 8 && startsWithAscii(bytes, 'ftyp', 4);
  }

  if (mime === 'audio/mpeg' || mime === 'audio/mp3') {
    return (
      startsWithAscii(bytes, 'ID3', 0) ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    );
  }

  if (mime === 'audio/aac') {
    return (
      (bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0) ||
      startsWithAscii(bytes, 'ADIF', 0) ||
      (bytes.length >= 8 && startsWithAscii(bytes, 'ftyp', 4))
    );
  }

  return false;
}

export async function validateFileForCaseStorage(
  file: File,
  scope: 'document' | 'audio' | 'all' = 'all'
): Promise<{ ok: true; mimeType: string } | { ok: false; error: string }> {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return { ok: false, error: 'Selected file is empty (0 bytes).' };
  }
  if (file.size > MAX_STORAGE_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'File exceeds the 15 MB Firebase Storage upload limit.',
    };
  }

  const resolvedMime = resolveAllowedStorageMimeType(file, scope);
  if (!resolvedMime) {
    return {
      ok: false,
      error:
        scope === 'audio'
          ? 'Unsupported audio format. Please select WEBM, WAV, MP3, M4A, OGG, AAC, or FLAC.'
          : scope === 'document'
            ? 'Unsupported document format. Please upload a PDF, JPG, PNG, or WebP file.'
            : 'Unsupported file format. Only PDF, JPG, PNG, WebP, or supported audio files are allowed.',
    };
  }

  try {
    const headerBuf = await file.slice(0, 64).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);
    if (!verifyBufferMagicBytes(bytes, resolvedMime)) {
      return {
        ok: false,
        error: `File contents do not match the declared ${resolvedMime} format.`,
      };
    }
  } catch {
    return { ok: false, error: 'Unable to inspect selected file header.' };
  }

  return { ok: true, mimeType: resolvedMime };
}
