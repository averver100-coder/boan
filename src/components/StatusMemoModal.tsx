import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  ADMIN_TEACHER_STATUS_LIST,
  EXCLUSION_REASON_PRESETS,
  type TeacherCheckStatus,
  type TeacherRecord,
} from '../types/boan';

interface StatusMemoModalProps {
  teacher: TeacherRecord | null;
  initialStatus?: TeacherCheckStatus;
  onClose: () => void;
  onSave: (teacherId: string, status: TeacherCheckStatus, memo: string) => Promise<void>;
}

export const StatusMemoModal: React.FC<StatusMemoModalProps> = ({
  teacher,
  initialStatus,
  onClose,
  onSave,
}) => {
  const [status, setStatus] = useState<TeacherCheckStatus>('제외');
  const [memo, setMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (teacher) {
      setStatus(initialStatus || teacher.status);
      setMemo(teacher.memo || '');
    }
  }, [teacher, initialStatus]);

  if (!teacher) return null;

  const handlePresetClick = (preset: string) => {
    if (!memo.trim()) {
      setMemo(preset);
    } else if (!memo.includes(preset)) {
      setMemo(`${preset} · ${memo.trim()}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSave(teacher.id, status, memo.trim());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-memo-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 id="status-memo-title" className="text-base font-semibold text-slate-900">
              상태 및 사유 메모 수정
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {teacher.name} · {teacher.department}
              {teacher.position ? ` (${teacher.position})` : ''}
            </p>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              점검 상태
            </label>
            <div
              className={`grid gap-1.5 ${
                teacher.status === '확인요청' ? 'grid-cols-4' : 'grid-cols-3'
              }`}
            >
              {(teacher.status === '확인요청'
                ? ([...ADMIN_TEACHER_STATUS_LIST, '확인요청'] as TeacherCheckStatus[])
                : ADMIN_TEACHER_STATUS_LIST
              ).map((item) => {
                const active = status === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setStatus(item)}
                    className={`rounded-lg border py-2 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-800 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {status === '제외' && (
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-1.5">
                제외 사유 빠른 선택
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EXCLUSION_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handlePresetClick(preset)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="teacher-memo-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {status === '제외' ? '제외 사유 / 상세 메모' : '점검 메모'}
            </label>
            <textarea
              id="teacher-memo-input"
              rows={3}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder={
                status === '제외'
                  ? '예: 병가 (12/01~12/15), 장기출장, 공용 PC 등'
                  : '예: 100점 확인, 백신 업데이트 안내 완료 등'
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting ? '저장 중...' : '변경 저장'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
