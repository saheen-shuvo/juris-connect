import React, { useEffect, useState } from 'react';
import { Download, FileText, ShieldCheck, X } from 'lucide-react';
import type { CaseDocumentRecord } from '../types/legalbd';

export interface ActiveDocumentPreview {
  record: CaseDocumentRecord;
  blob: Blob;
  mimeType: string;
}

interface DocumentPreviewModalProps {
  preview: ActiveDocumentPreview | null;
  onClose: () => void;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  preview,
  onClose,
}) => {
  const [objectUrl, setObjectUrl] = useState<string>('');

  useEffect(() => {
    if (!preview) {
      setObjectUrl('');
      return;
    }
    const url = URL.createObjectURL(preview.blob);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [preview]);

  if (!preview || !objectUrl) return null;

  const isImage = preview.mimeType.startsWith('image/');
  const isAudio = preview.mimeType.startsWith('audio/');
  const isPdf = preview.mimeType === 'application/pdf';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Document preview: ${preview.record.documentTitle}`}
    >
      <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[#CBECE0] dark:border-[#164638] bg-[#F3FBF7] dark:bg-[#103228]">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#0A2E23] dark:text-white truncate flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#059669] shrink-0" />
              <span className="truncate">{preview.record.documentTitle}</span>
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/75 truncate flex items-center gap-1.5 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span className="truncate">
                {preview.record.fileName} · {preview.mimeType} · Verified authenticated access
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={objectUrl}
              download={preview.record.fileName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="p-1.5 rounded-lg text-[#426357] dark:text-emerald-200 hover:bg-[#E6F7F0] dark:hover:bg-[#164638] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-3 sm:p-4 bg-[#F7FCF9] dark:bg-[#071A14] flex items-center justify-center min-h-[240px]">
          {isImage && (
            <img
              src={objectUrl}
              alt={preview.record.documentTitle}
              className="max-w-full max-h-[72vh] rounded-lg border border-[#CBECE0] dark:border-[#164638] object-contain"
            />
          )}
          {isAudio && (
            <div className="w-full max-w-lg bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-5 sm:p-6 space-y-3 text-center">
              <p className="text-xs font-semibold text-[#0A2E23] dark:text-white">
                VoiceBridge Intake Audio Playback
              </p>
              <audio controls src={objectUrl} className="w-full" />
            </div>
          )}
          {isPdf && (
            <iframe
              src={objectUrl}
              title={preview.record.documentTitle}
              className="w-full h-[60vh] sm:h-[70vh] rounded-lg border border-[#CBECE0] dark:border-[#164638] bg-white"
            />
          )}
          {!isImage && !isAudio && !isPdf && (
            <div className="text-center text-xs text-[#426357] dark:text-emerald-100/80 space-y-2">
              <p>Preview is not available for this format. Use the Download button above.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
