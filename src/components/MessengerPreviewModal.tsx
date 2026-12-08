import React, { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';

interface MessengerPreviewModalProps {
  open: boolean;
  title: string;
  subtitle: string;
  text: string;
  copiedInitially: boolean;
  onClose: () => void;
  onCopiedAgain: () => void;
}

export const MessengerPreviewModal: React.FC<MessengerPreviewModalProps> = ({
  open,
  title,
  subtitle,
  text,
  copiedInitially,
  onClose,
  onCopiedAgain,
}) => {
  const [editedText, setEditedText] = useState(text);
  const [justCopied, setJustCopied] = useState(copiedInitially);

  React.useEffect(() => {
    setEditedText(text);
    setJustCopied(copiedInitially);
  }, [text, copiedInitially, open]);

  if (!open) return null;

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(editedText);
    if (ok) {
      setJustCopied(true);
      onCopiedAgain();
      setTimeout(() => setJustCopied(false), 2500);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="messenger-preview-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 id="messenger-preview-title" className="text-base font-semibold text-slate-900">
              {title}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">
              쿨메신저에 바로 붙여넣기(Ctrl+V)할 수 있습니다. 필요 시 아래 문구를 수정한 뒤 다시 복사하세요.
            </span>
          </div>
          <textarea
            value={editedText}
            onChange={(e) => setEditedText(e.target.value)}
            rows={13}
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-800 font-sans focus:bg-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-100 bg-slate-50/60">
          <span className="text-xs text-emerald-700 font-medium">
            {justCopied ? '클립보드에 복사되었습니다.' : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              닫기
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] transition-colors cursor-pointer"
            >
              {justCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {justCopied ? '복사 완료' : '다시 복사'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
