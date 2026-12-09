import React from 'react';
import type { TeacherCheckStatus, TeacherRecord } from '../types/boan';

interface TeacherKpiSummaryProps {
  teachers: TeacherRecord[];
  activeFilter: '전체' | TeacherCheckStatus;
  onSelectFilter: (filter: '전체' | TeacherCheckStatus) => void;
  loading: boolean;
}

export const TeacherKpiSummary: React.FC<TeacherKpiSummaryProps> = ({
  teachers,
  activeFilter,
  onSelectFilter,
  loading,
}) => {
  const totalCount = teachers.length;
  const excludedCount = teachers.filter((t) => t.status === '제외').length;
  const completedCount = teachers.filter((t) => t.status === '이행완료').length;
  const pendingCount = teachers.filter((t) => t.status === '확인요청').length;
  const incompleteCount = teachers.filter((t) => t.status === '미이행').length;
  const targetCount = Math.max(0, totalCount - excludedCount);

  const completedPct =
    targetCount > 0 ? Math.round((completedCount / targetCount) * 1000) / 10 : 0;

  if (loading) {
    return (
      <section className="shrink-0 w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="px-3.5 py-2 sm:px-4 sm:py-2.5 space-y-1.5 animate-pulse">
              <div className="h-3 w-16 bg-slate-200 rounded" />
              <div className="h-6 w-14 bg-slate-200 rounded" />
              <div className="h-2.5 w-20 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
        <div className="border-t border-slate-200/80 px-3.5 sm:px-4 py-1.5 bg-slate-50/70">
          <div className="h-2 w-full bg-slate-200 rounded-full animate-pulse" />
        </div>
      </section>
    );
  }

  const metrics: Array<{
    key: '전체' | TeacherCheckStatus;
    label: string;
    value: number;
    subtext: string;
    valueClass: string;
    dotClass: string;
  }> = [
    {
      key: '전체',
      label: '교사망 대상',
      value: targetCount,
      subtext: `전체 ${totalCount}명 · 제외 제외`,
      valueClass: targetCount === 0 ? 'text-[#334155]' : 'text-slate-900',
      dotClass: 'bg-[#2563EB]',
    },
    {
      key: '이행완료',
      label: '이행완료',
      value: completedCount,
      subtext: `대상 대비 ${completedPct.toFixed(1)}%`,
      valueClass: completedCount === 0 ? 'text-[#334155]' : 'text-emerald-600',
      dotClass: 'bg-emerald-500',
    },
    {
      key: '미이행',
      label: '미이행',
      value: incompleteCount,
      subtext: incompleteCount > 0 ? '쿨메신저 안내 대상' : '미이행 없음',
      valueClass: incompleteCount === 0 ? 'text-[#334155]' : 'text-rose-600',
      dotClass: 'bg-rose-500',
    },
    {
      key: '제외',
      label: '제외 인원',
      value: excludedCount,
      subtext: '연가·병가·출장·공용 등',
      valueClass: excludedCount === 0 ? 'text-[#334155]' : 'text-indigo-700',
      dotClass: 'bg-indigo-500',
    },
  ];

  return (
    <section
      aria-label="월간 교사망 점검 요약"
      className="shrink-0 w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden"
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
        {metrics.map((m, idx) => {
          const isSelected = activeFilter === m.key;
          const cornerRadiusClass =
            idx === 0
              ? 'rounded-tl-[15px]'
              : idx === 1
                ? 'rounded-tr-[15px] lg:rounded-tr-none'
                : idx === metrics.length - 1
                  ? 'lg:rounded-tr-[15px]'
                  : '';
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => onSelectFilter(m.key)}
              className={`text-left px-3.5 py-2 sm:px-4 sm:py-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB] ${cornerRadiusClass} ${
                isSelected
                  ? 'relative z-[1] bg-blue-50/80 ring-2 ring-inset ring-[#2563EB]'
                  : 'hover:bg-slate-50/90'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 leading-tight">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 whitespace-nowrap">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${m.dotClass}`}
                    aria-hidden="true"
                  />
                  {m.label}
                </span>
                {isSelected && (
                  <span className="inline-flex items-center rounded-full bg-[#2563EB] px-2 py-0.5 text-[10px] font-bold text-white leading-none whitespace-nowrap">
                    선택됨
                  </span>
                )}
              </div>

              <div className="mt-1 flex items-baseline gap-1">
                <span
                  className={`num-tabular text-xl sm:text-2xl font-extrabold leading-none ${m.valueClass}`}
                >
                  {m.value}
                </span>
                <span className="text-xs font-bold text-slate-600">명</span>
              </div>

              <p className="mt-0.5 text-[11px] font-medium text-slate-500 leading-tight truncate num-tabular">
                {m.subtext}
              </p>
            </button>
          );
        })}
      </div>

      {/* Progress Bar Strip (Compact) */}
      <div className="border-t border-slate-200/80 bg-slate-50/80 px-3.5 sm:px-4 py-1.5 sm:py-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1">
          <div className="flex flex-wrap items-center gap-2 text-slate-800 font-bold">
            <span>월간 이행 진행률</span>
            <span
              className={`num-tabular text-[13px] font-extrabold ${
                completedPct === 0 ? 'text-[#334155]' : 'text-[#2563EB]'
              }`}
            >
              {completedPct.toFixed(1)}%
            </span>
            <span className="text-slate-300" aria-hidden="true">
              |
            </span>
            <span className="num-tabular font-bold text-slate-700">
              {completedCount} / {targetCount}명 완료
            </span>
          </div>
          <div className="hidden sm:flex flex-wrap items-center gap-2 text-xs font-bold num-tabular">
            <span className={completedCount === 0 ? 'text-[#334155]' : 'text-emerald-700'}>
              이행완료 {completedCount}명
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className={incompleteCount === 0 ? 'text-[#334155]' : 'text-rose-700'}>
              미이행 {incompleteCount}명
            </span>
            {pendingCount > 0 && (
              <>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-amber-700">기존 확인요청 {pendingCount}명</span>
              </>
            )}
          </div>
        </div>

        <div
          className="h-2 w-full rounded-full bg-slate-200 overflow-hidden flex"
          role="progressbar"
          aria-valuenow={Math.round(completedPct)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="월간 교사망 이행률"
        >
          <div
            className="h-full bg-[#2563EB] transition-all duration-300"
            style={{ width: `${Math.min(100, completedPct)}%` }}
            title={`이행완료 ${completedPct.toFixed(1)}%`}
          />
        </div>
      </div>
    </section>
  );
};
