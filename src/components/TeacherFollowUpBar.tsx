import React from 'react';
import {
  ClipboardCopy,
  Eye,
  Send,
  UserPlus,
} from 'lucide-react';
import type { RemindStage, TeacherRecord } from '../types/boan';
import { REMIND_STAGE_OPTIONS } from '../utils/messengerHelper.js';

interface TeacherFollowUpBarProps {
  teachers: TeacherRecord[];
  remindStage: RemindStage;
  onChangeRemindStage: (stage: RemindStage) => void;
  onCopyAndRecordReminder: () => void;
  onOpenReminderPreview: () => void;
  onOpenQuickRegister: () => void;
  recordingReminder: boolean;
}

export const TeacherFollowUpBar: React.FC<TeacherFollowUpBarProps> = ({
  teachers,
  remindStage,
  onChangeRemindStage,
  onCopyAndRecordReminder,
  onOpenReminderPreview,
  onOpenQuickRegister,
  recordingReminder,
}) => {
  const nonCompliant = teachers.filter((t) => t.status === '미이행');
  const remindedAtLeastOnce = nonCompliant.filter(
    (t) => (Number(t.remindCount) || 0) > 0
  ).length;
  const unremindedCount = Math.max(0, nonCompliant.length - remindedAtLeastOnce);

  return (
    <section
      aria-label="미이행자 독촉 및 빠른 등록 도구"
      className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden divide-y divide-slate-100"
    >
      {/* Row 1: 3-Stage Segmented Selector + Live Non-Compliant Summary */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
        <div
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80 overflow-x-auto max-w-full"
          role="tablist"
          aria-label="쿨메신저 독촉 단계 선택"
        >
          {REMIND_STAGE_OPTIONS.map((opt) => {
            const active = remindStage === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeRemindStage(opt.id as RemindStage)}
                className={`h-9 px-3.5 rounded-lg text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? opt.id === 'final'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-white/80'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Crisp Numeric Metadata */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] sm:text-sm md:justify-end">
          <span
            className={`num-tabular font-extrabold whitespace-nowrap ${
              nonCompliant.length === 0 ? 'text-[#334155]' : 'text-rose-600'
            }`}
          >
            미이행 {nonCompliant.length}명
          </span>
          {nonCompliant.length > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                |
              </span>
              <span className="num-tabular font-semibold text-slate-600 whitespace-nowrap">
                기발송{' '}
                <strong
                  className={
                    remindedAtLeastOnce === 0 ? 'text-[#334155]' : 'text-amber-700'
                  }
                >
                  {remindedAtLeastOnce}
                </strong>
                명 · 미발송{' '}
                <strong
                  className={
                    unremindedCount === 0 ? 'text-[#334155]' : 'text-slate-900'
                  }
                >
                  {unremindedCount}
                </strong>
                명
              </span>
            </>
          )}
        </div>
      </div>

      {/* Row 2: Balanced Secondary & Primary Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50/55 px-4 sm:px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenQuickRegister}
            className="inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-[13px] font-bold text-slate-800 hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
          >
            <UserPlus className="w-4 h-4 text-[#2563EB] shrink-0" />
            빠른 미이행자 등록
          </button>

          <button
            type="button"
            onClick={onOpenReminderPreview}
            className="inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-[13px] font-bold text-slate-800 hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
          >
            <Eye className="w-4 h-4 text-slate-600 shrink-0" />
            문구 미리보기
          </button>
        </div>

        <button
          type="button"
          disabled={recordingReminder}
          onClick={onCopyAndRecordReminder}
          className={`inline-flex items-center justify-center gap-2 h-10 rounded-xl px-4.5 text-[13px] font-bold text-white shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
            remindStage === 'final' && nonCompliant.length > 0
              ? 'bg-rose-600 hover:bg-rose-700'
              : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
          }`}
        >
          {nonCompliant.length > 0 ? (
            <Send className="w-4 h-4 shrink-0" />
          ) : (
            <ClipboardCopy className="w-4 h-4 shrink-0" />
          )}
          {recordingReminder
            ? '복사 및 기록 중...'
            : nonCompliant.length > 0
              ? '안내문 복사 및 발송 횟수 +1 기록'
              : '점검 완료 안내문 복사'}
        </button>
      </div>
    </section>
  );
};
