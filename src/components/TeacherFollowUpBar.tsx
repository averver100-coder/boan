import React from 'react';
import {
  ClipboardCopy,
  Eye,
  RotateCcw,
  Send,
  UserPlus,
} from 'lucide-react';
import type { RemindStage, TeacherRecord } from '../types/boan';

interface TeacherFollowUpBarProps {
  teachers: TeacherRecord[];
  selectedIds: string[];
  remindStage: RemindStage;
  onChangeRemindStage: (stage: RemindStage) => void;
  onCopyAndRecordReminder: () => void;
  onOpenRevertReminder: () => void;
  onOpenReminderPreview: () => void;
  onOpenQuickRegister: () => void;
  recordingReminder: boolean;
  revertingReminder?: boolean;
}

const COMPACT_STAGE_TABS: Array<{ id: RemindStage; label: string }> = [
  { id: 'first', label: '1차 정기' },
  { id: 'second', label: '2차 독촉' },
  { id: 'final', label: '최종 마감' },
];

export const TeacherFollowUpBar: React.FC<TeacherFollowUpBarProps> = ({
  teachers,
  selectedIds,
  remindStage,
  onChangeRemindStage,
  onCopyAndRecordReminder,
  onOpenRevertReminder,
  onOpenReminderPreview,
  onOpenQuickRegister,
  recordingReminder,
  revertingReminder = false,
}) => {
  const underScoreCount = teachers.filter((t) => t.status === '점수미달').length;
  const nonCompliantCount = teachers.filter(
    (t) => t.status === '미이행' || t.status === '점수미달'
  ).length;
  const recordedCount = teachers.filter((t) => (Number(t.remindCount) || 0) > 0).length;
  const selectedRecordedCount =
    selectedIds.length > 0
      ? teachers.filter(
          (t) => selectedIds.includes(t.id) && (Number(t.remindCount) || 0) > 0
        ).length
      : 0;
  const busy = recordingReminder || revertingReminder;

  return (
    <section
      aria-label="쿨메신저 안내문 발송 액션 바"
      className="shrink-0 w-full min-w-0 rounded-xl border border-slate-200/95 bg-white shadow-2xs px-3 sm:px-4 py-2"
    >
      <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
        {/* Left Group: Segmented Stage Tabs -> Preview Button -> Quick Register */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200/80 shrink-0"
            role="tablist"
            aria-label="쿨메신저 안내 단계 선택"
          >
            {COMPACT_STAGE_TABS.map((opt) => {
              const active = remindStage === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeRemindStage(opt.id)}
                  className={`h-8 px-2.5 sm:px-3 rounded-md text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? opt.id === 'final'
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : 'bg-[#2563EB] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenReminderPreview}
            title="쿨메신저 안내문 미리보기 및 대상자 붙여넣기"
            aria-label="쿨메신저 안내문 미리보기"
            className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>미리보기</span>
          </button>

          <button
            type="button"
            onClick={onOpenQuickRegister}
            className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            <span>빠른 미이행자 등록</span>
          </button>
        </div>

        {/* Right Actions: Revert/Reset + Primary CTA */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            disabled={busy || recordedCount === 0}
            onClick={onOpenRevertReminder}
            title={
              recordedCount === 0
                ? '되돌릴 발송 기록이 없습니다.'
                : selectedRecordedCount > 0
                  ? `선택된 ${selectedRecordedCount}명 또는 전체 ${recordedCount}명의 발송 기록 되돌리기/초기화`
                  : `발송 기록이 있는 ${recordedCount}명의 기록 되돌리기/초기화`
            }
            className="inline-flex items-center justify-center gap-1 h-8 sm:h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed num-tabular"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>
              {revertingReminder
                ? '원복 중...'
                : selectedRecordedCount > 0
                  ? `발송 기록 -1 / 초기화 (선택 ${selectedRecordedCount}명)`
                  : recordedCount > 0
                    ? `발송 기록 -1 / 초기화 (${recordedCount}명)`
                    : '발송 기록 -1 / 초기화'}
            </span>
          </button>

          <button
            type="button"
            disabled={busy || teachers.length === 0}
            onClick={onCopyAndRecordReminder}
            className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-lg px-3.5 sm:px-4 text-xs sm:text-[13px] font-bold text-white shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed num-tabular ${
              remindStage === 'final' && nonCompliantCount > 0
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
            }`}
          >
            {nonCompliantCount > 0 ? (
              <Send className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ClipboardCopy className="w-3.5 h-3.5 shrink-0" />
            )}
            {recordingReminder
              ? '복사 및 기록 중...'
              : teachers.length === 0
                ? '점검 대상 없음'
                : nonCompliantCount > 0
                  ? underScoreCount > 0
                    ? `안내문 복사 및 발송 +1 기록 (미이행·미달 ${nonCompliantCount}명)`
                    : `안내문 복사 및 발송 +1 기록 (미이행 ${nonCompliantCount}명)`
                  : '점검 완료 안내문 복사'}
          </button>
        </div>
      </div>
    </section>
  );
};
