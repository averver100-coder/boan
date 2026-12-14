import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Send, X } from 'lucide-react';
import type { RemindStage, TeacherRecord } from '../types/boan';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  buildTeacherCoolMessengerNotice,
  formatRemindCountBadge,
  REMIND_STAGE_OPTIONS,
} from '../utils/messengerHelper.js';

interface TeacherReminderModalProps {
  open: boolean;
  month: string;
  teachers: TeacherRecord[];
  stage: RemindStage;
  onChangeStage: (stage: RemindStage) => void;
  onClose: () => void;
  onCopyAndRecord: (payload: {
    text: string;
    targetIds: string[];
    stage: RemindStage;
  }) => Promise<void>;
  onCopiedOnly: () => void;
}

export const TeacherReminderModal: React.FC<TeacherReminderModalProps> = ({
  open,
  month,
  teachers,
  stage,
  onChangeStage,
  onClose,
  onCopyAndRecord,
  onCopiedOnly,
}) => {
  const nonCompliantTeachers = useMemo(
    () => teachers.filter((t) => t.status === '미이행'),
    [teachers]
  );

  const [excludedIds, setExcludedIds] = useState<Record<string, boolean>>({});
  const [deadlineText, setDeadlineText] = useState('');
  const [editedText, setEditedText] = useState('');
  const [isCustomEdited, setIsCustomEdited] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [justCopied, setJustCopied] = useState(false);

  const selectedTargetIds = useMemo(
    () =>
      nonCompliantTeachers
        .filter((t) => !excludedIds[t.id])
        .map((t) => t.id),
    [nonCompliantTeachers, excludedIds]
  );

  const generatedText = useMemo(() => {
    const appUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '';
    return buildTeacherCoolMessengerNotice({
      month,
      teachers,
      appUrl,
      stage,
      deadlineText,
      targetIds:
        nonCompliantTeachers.length > 0 && selectedTargetIds.length > 0
          ? selectedTargetIds
          : undefined,
    });
  }, [month, teachers, stage, deadlineText, nonCompliantTeachers.length, selectedTargetIds]);

  useEffect(() => {
    if (open) {
      setExcludedIds({});
      setIsCustomEdited(false);
      setJustCopied(false);
    }
  }, [open]);

  useEffect(() => {
    if (!isCustomEdited) {
      setEditedText(generatedText);
    }
  }, [generatedText, isCustomEdited]);

  if (!open) return null;

  const handleStageSwitch = (nextStage: RemindStage) => {
    onChangeStage(nextStage);
    setIsCustomEdited(false);
  };

  const handleCopyOnly = async () => {
    const ok = await copyTextToClipboard(editedText);
    if (ok) {
      setJustCopied(true);
      onCopiedOnly();
      setTimeout(() => setJustCopied(false), 2200);
    }
  };

  const handleCopyAndRecordClick = async () => {
    setSubmitting(true);
    try {
      await onCopyAndRecord({
        text: editedText,
        targetIds: selectedTargetIds,
        stage,
      });
      setJustCopied(true);
      setTimeout(() => setJustCopied(false), 2200);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-reminder-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <div>
            <h2
              id="teacher-reminder-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              단계별 쿨메신저 보안점검 안내문
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              기준 월 <span className="font-mono-tabular font-medium text-slate-700">{month}</span>{' '}
              · 100점 미만·미점검 대상{' '}
              <span className="font-mono-tabular font-semibold text-rose-700">
                {nonCompliantTeachers.length}명
              </span>{' '}
              자동 필터링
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

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* 3-Stage Tone Selector + Optional Deadline */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
              role="tablist"
              aria-label="독촉 톤 선택"
            >
              {REMIND_STAGE_OPTIONS.map((opt) => {
                const active = stage === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleStageSwitch(opt.id as RemindStage)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? opt.id === 'final'
                          ? 'bg-white text-rose-700 shadow-xs'
                          : 'bg-white text-[#1D4ED8] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={deadlineText}
              onChange={(e) => {
                setDeadlineText(e.target.value);
                setIsCustomEdited(false);
              }}
              placeholder="마감 기한 (선택, 예: 오늘 17시)"
              aria-label="마감 기한 문구"
              className="sm:w-52 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* Recipient Checklist with Current Reminder History */}
          {nonCompliantTeachers.length > 0 && (
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 bg-slate-50 border-b border-slate-100 text-xs">
                <span className="font-semibold text-slate-700">
                  발송 대상 (100점 미만 · 미점검 {selectedTargetIds.length}/{nonCompliantTeachers.length}명)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedTargetIds.length === nonCompliantTeachers.length) {
                      const allEx: Record<string, boolean> = {};
                      nonCompliantTeachers.forEach((t) => {
                        allEx[t.id] = true;
                      });
                      setExcludedIds(allEx);
                    } else {
                      setExcludedIds({});
                    }
                    setIsCustomEdited(false);
                  }}
                  className="text-[11px] font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                >
                  {selectedTargetIds.length === nonCompliantTeachers.length
                    ? '전체 해제'
                    : '전체 선택'}
                </button>
              </div>
              <div className="max-h-32 overflow-y-auto divide-y divide-slate-100">
                {nonCompliantTeachers.map((t) => {
                  const checked = !excludedIds[t.id];
                  const count = Number(t.remindCount) || 0;
                  return (
                    <label
                      key={t.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setExcludedIds((prev) => ({
                              ...prev,
                              [t.id]: !prev[t.id],
                            }));
                            setIsCustomEdited(false);
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8] focus:ring-blue-500 shrink-0"
                        />
                        <span className="font-semibold text-slate-900 whitespace-nowrap">
                          {t.name}
                        </span>
                        <span className="text-[11px] text-slate-500 truncate">
                          {t.department || t.ipAddress || ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular shrink-0">
                        <span
                          className={
                            count >= 2
                              ? 'font-semibold text-rose-700'
                              : count === 1
                                ? 'font-medium text-amber-700'
                                : 'text-slate-400'
                          }
                        >
                          {formatRemindCountBadge(count)}
                        </span>
                        {t.lastRemindedAt && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="text-slate-400">{t.lastRemindedAt.slice(5)}</span>
                          </>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Message Editor */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="teacher-reminder-textarea"
                className="text-xs font-semibold text-slate-700"
              >
                쿨메신저 안내문 미리보기 (직접 수정 가능)
              </label>
              {isCustomEdited && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomEdited(false);
                    setEditedText(generatedText);
                  }}
                  className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  자동 생성 문구로 복원
                </button>
              )}
            </div>
            <textarea
              id="teacher-reminder-textarea"
              value={editedText}
              onChange={(e) => {
                setEditedText(e.target.value);
                setIsCustomEdited(true);
              }}
              rows={11}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-800 font-sans focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 shrink-0">
          <span className="text-xs text-emerald-700 font-medium">
            {justCopied ? '클립보드에 복사되었습니다.' : ''}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyOnly}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {justCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              문구만 복사
            </button>
            {nonCompliantTeachers.length > 0 && (
              <button
                type="button"
                disabled={submitting || selectedTargetIds.length === 0}
                onClick={handleCopyAndRecordClick}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                  stage === 'final'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                {submitting
                  ? '기록 중...'
                  : `안내문 복사 및 발송 횟수 +1 기록 (${selectedTargetIds.length}명)`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
