import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw, Send, Trash2, X } from 'lucide-react';
import type { RemindStage, TeacherRecord } from '../types/boan';
import { formatRemindCountBadge } from '../utils/messengerHelper.js';

export interface PendingRecordReminder {
  text?: string;
  targetIds: string[];
  stage: RemindStage;
}

interface ReminderRecordConfirmModalProps {
  pending: PendingRecordReminder | null;
  teachers: TeacherRecord[];
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function getStageShortOrdinal(stage: RemindStage): string {
  if (stage === 'second') return '2차';
  if (stage === 'final') return '최종';
  return '1차';
}

export const ReminderRecordConfirmModal: React.FC<ReminderRecordConfirmModalProps> = ({
  pending,
  teachers,
  submitting,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending, submitting, onCancel]);

  const targetTeachers = useMemo(() => {
    if (!pending) return [];
    const targetSet = new Set(pending.targetIds);
    return teachers.filter((t) => targetSet.has(t.id));
  }, [pending, teachers]);

  if (!pending) return null;

  const targetCount = targetTeachers.length || pending.targetIds.length;
  const stageOrdinal = getStageShortOrdinal(pending.stage);
  const isFinal = pending.stage === 'final';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-record-confirm-title"
      onClick={() => {
        if (!submitting) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isFinal ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-[#2563EB]'
              }`}
            >
              <Send className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="reminder-record-confirm-title"
                className="text-[15px] font-extrabold text-slate-900 leading-snug"
              >
                {targetCount}명에게 {stageOrdinal} 발송 기록을 +1 추가할까요?
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                확인을 누르면 안내문이 클립보드에 복사되고, 아래 대상자의 발송 횟수가 즉시 +1 기록됩니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            aria-label="닫기"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {targetTeachers.length > 0 && (
          <div className="mx-5 mb-4 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-slate-500 mb-1.5 num-tabular">
              기록 대상 ({targetTeachers.length}명)
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {targetTeachers.slice(0, 18).map((t) => {
                const count = Number(t.remindCount) || 0;
                return (
                  <span
                    key={t.id}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-800"
                  >
                    <span>{t.name}</span>
                    {count > 0 && (
                      <span className="text-[10px] font-extrabold text-amber-700 num-tabular">
                        ({count}차→{count + 1}차)
                      </span>
                    )}
                  </span>
                );
              })}
              {targetTeachers.length > 18 && (
                <span className="inline-flex items-center px-1.5 py-0.5 text-[11px] font-bold text-slate-500 num-tabular">
                  외 +{targetTeachers.length - 18}명
                </span>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200/80 bg-slate-50/70">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className={`inline-flex items-center gap-1.5 h-9 rounded-lg px-4 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50 num-tabular ${
              isFinal
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? '기록 중...' : `확인 (${targetCount}명 +1 기록)`}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ReminderRevertModalProps {
  open: boolean;
  teachers: TeacherRecord[];
  selectedIds: string[];
  submitting: boolean;
  onClose: () => void;
  onRevert: (targetIds: string[], mode: 'decrement' | 'reset') => void;
}

export const ReminderRevertModal: React.FC<ReminderRevertModalProps> = ({
  open,
  teachers,
  selectedIds,
  submitting,
  onClose,
  onRevert,
}) => {
  const allRecordedTeachers = useMemo(
    () => teachers.filter((t) => (Number(t.remindCount) || 0) > 0),
    [teachers]
  );

  const selectedRecordedTeachers = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const selectedSet = new Set(selectedIds);
    return allRecordedTeachers.filter((t) => selectedSet.has(t.id));
  }, [allRecordedTeachers, selectedIds]);

  const [scope, setScope] = useState<'selected' | 'all'>('all');

  useEffect(() => {
    if (open) {
      setScope(selectedRecordedTeachers.length > 0 ? 'selected' : 'all');
    }
  }, [open, selectedRecordedTeachers.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const activeTargets =
    scope === 'selected' && selectedRecordedTeachers.length > 0
      ? selectedRecordedTeachers
      : allRecordedTeachers;
  const activeTargetIds = activeTargets.map((t) => t.id);
  const hasMultipleStages = activeTargets.some((t) => (Number(t.remindCount) || 0) >= 2);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-revert-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="reminder-revert-modal-title"
                className="text-[15px] font-extrabold text-slate-900 leading-snug"
              >
                발송 기록 되돌리기 (-1 / 초기화)
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                잘못 기록된 발송 배지를 즉시 되돌립니다. 1차 발송 상태에서 -1 또는 초기화를 선택하면 미발송 상태로 원복됩니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pb-4 space-y-3">
          {/* Scope Selector */}
          {selectedRecordedTeachers.length > 0 ? (
            <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1 border border-slate-200/80">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setScope('selected')}
                className={`flex-1 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer num-tabular ${
                  scope === 'selected'
                    ? 'bg-white text-[#2563EB] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                체크된 대상자 ({selectedRecordedTeachers.length}명)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setScope('all')}
                className={`flex-1 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer num-tabular ${
                  scope === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                발송 기록 있는 전체 ({allRecordedTeachers.length}명)
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-600">
              현재 발송 기록이 있는 <strong className="text-slate-900 num-tabular">{allRecordedTeachers.length}명</strong> 전체가 대상입니다. 특정 교원만 되돌리려면 목록에서 체크박스를 먼저 선택해 주세요.
            </div>
          )}

          {/* Target Preview */}
          {activeTargets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs font-semibold text-slate-500">
              되돌릴 발송 기록이 있는 교원이 없습니다.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-slate-500 mb-1.5 num-tabular">
                원복 대상 ({activeTargets.length}명)
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {activeTargets.slice(0, 20).map((t) => {
                  const count = Number(t.remindCount) || 0;
                  return (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-800"
                    >
                      <span>{t.name}</span>
                      <span
                        className={`text-[10px] font-extrabold num-tabular ${
                          count >= 2 ? 'text-rose-600' : 'text-amber-700'
                        }`}
                      >
                        {formatRemindCountBadge(count)}
                      </span>
                    </span>
                  );
                })}
                {activeTargets.length > 20 && (
                  <span className="inline-flex items-center px-1.5 py-0.5 text-[11px] font-bold text-slate-500 num-tabular">
                    외 +{activeTargets.length - 20}명
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200/80 bg-slate-50/70">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            취소
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting || activeTargetIds.length === 0}
              onClick={() => onRevert(activeTargetIds, 'decrement')}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-amber-300 bg-amber-50 px-3.5 text-xs font-bold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-40 num-tabular"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {submitting ? '처리 중...' : `발송 -1 되돌리기 (${activeTargetIds.length}명)`}
            </button>

            <button
              type="button"
              disabled={submitting || activeTargetIds.length === 0}
              onClick={() => onRevert(activeTargetIds, 'reset')}
              title={
                hasMultipleStages
                  ? '2차 이상 기록된 대상도 모두 미발송(0)으로 초기화합니다.'
                  : '선택 범위의 발송 기록을 모두 미발송(0)으로 초기화합니다.'
              }
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-700 shadow-xs transition-colors cursor-pointer disabled:opacity-40 num-tabular"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {submitting ? '처리 중...' : '0으로 초기화'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
