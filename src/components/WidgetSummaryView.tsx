import React, { useState } from 'react';
import { ArrowLeft, Monitor, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import type { WidgetSummaryData } from '../types/boan';

interface WidgetSummaryViewProps {
  summary: WidgetSummaryData | null;
  loading: boolean;
  onRefresh: () => void;
  onExitWidgetMode: () => void;
}

export const WidgetSummaryView: React.FC<WidgetSummaryViewProps> = ({
  summary,
  loading,
  onRefresh,
  onExitWidgetMode,
}) => {
  const [logoError, setLogoError] = useState(false);

  return (
    <div className="h-dvh w-full overflow-y-auto overflow-x-hidden overscroll-contain bg-[#F6F8FA] p-4 sm:p-6 flex items-center justify-center">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            {!logoError ? (
              <img
                src="/boanOn-logo.png"
                alt="보안ON 로고"
                onError={() => setLogoError(true)}
                className="h-9 w-auto max-w-[110px] object-contain shrink-0"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
                <ShieldCheck className="w-4.5 h-4.5" />
              </div>
            )}
            <div>
              <h1 className="font-display text-base font-bold text-slate-900">
                보안ON 요약 위젯
              </h1>
              <p className="text-[11px] text-slate-500 font-mono-tabular">
                {summary
                  ? `${summary.month} 교사망 · ${summary.quarter} 학생망 · 갱신 ${summary.updatedAt}`
                  : 'getWidgetSummary 불러오는 중...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              aria-label="위젯 새로고침"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onExitWidgetMode}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              전체 관리 화면
            </button>
          </div>
        </div>

        {loading || !summary ? (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 animate-pulse">
            <div className="h-36 rounded-lg bg-slate-100" />
            <div className="h-36 rounded-lg bg-slate-100" />
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Teacher Summary Card */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <UserCheck className="w-4 h-4 text-[#1D4ED8]" />
                  <span>월간 교사망 ({summary.month})</span>
                </div>
                <span className="font-mono-tabular text-lg font-bold text-[#1D4ED8]">
                  {summary.teacher.progressPct.toFixed(1)}%
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-[#1D4ED8] transition-all"
                  style={{ width: `${Math.min(100, summary.teacher.progressPct)}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono-tabular">
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="text-[10px] text-slate-500">이행완료</div>
                  <div className="text-sm font-semibold text-emerald-700 mt-0.5">
                    {summary.teacher.completedCount}/{summary.teacher.targetCount}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="text-[10px] text-slate-500">미이행</div>
                  <div className="text-sm font-semibold text-rose-700 mt-0.5">
                    {summary.teacher.incompleteCount}명
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="text-[10px] text-slate-500">제외</div>
                  <div className="text-sm font-semibold text-indigo-700 mt-0.5">
                    {summary.teacher.excludedCount}명
                  </div>
                </div>
              </div>
            </div>

            {/* Student Summary Card */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Monitor className="w-4 h-4 text-[#1D4ED8]" />
                  <span>분기별 학생망 ({summary.quarter})</span>
                </div>
                <span className="font-mono-tabular text-lg font-bold text-[#1D4ED8]">
                  {summary.student.progressPct.toFixed(1)}%
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all"
                  style={{ width: `${Math.min(100, summary.student.progressPct)}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono-tabular">
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="text-[10px] text-slate-500">완료 대수</div>
                  <div className="text-sm font-semibold text-emerald-700 mt-0.5">
                    {summary.student.checkedCount}대
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="text-[10px] text-slate-500">잔여 대수</div>
                  <div className="text-sm font-semibold text-rose-700 mt-0.5">
                    {summary.student.remainingCount}대
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="text-[10px] text-slate-500">완료 구역</div>
                  <div className="text-sm font-semibold text-slate-800 mt-0.5">
                    {summary.student.completedZoneCount}/{summary.student.zoneCount}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
