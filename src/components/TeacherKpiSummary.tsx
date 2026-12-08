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
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="p-5 sm:p-6 space-y-3 animate-pulse">
              <div className="h-4 w-24 bg-slate-200 rounded" />
              <div className="h-9 w-20 bg-slate-200 rounded" />
              <div className="h-3.5 w-28 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
        <div className="border-t border-slate-200/80 px-5 sm:px-6 py-4 bg-slate-50/70">
          <div className="h-3 w-full bg-slate-200 rounded-full animate-pulse" />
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
      className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden"
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
        {metrics.map((m) => {
          const isSelected = activeFilter === m.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => onSelectFilter(m.key)}
              className={`text-left p-5 sm:p-6 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB] ${
                isSelected
                  ? 'bg-blue-50/80 ring-2 ring-inset ring-[#2563EB]'
                  : 'hover:bg-slate-50/90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-700 whitespace-nowrap">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${m.dotClass}`}
                    aria-hidden="true"
                  />
                  {m.label}
                </span>
                {isSelected && (
                  <span className="inline-flex items-center rounded-full bg-[#2563EB] px-2.5 py-0.5 text-xs font-bold text-white whitespace-nowrap">
                    선택됨
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-baseline gap-1.5">
                <span
                  className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${m.valueClass}`}
                >
                  {m.value}
                </span>
                <span className="text-sm font-bold text-slate-600">명</span>
              </div>

              <p className="mt-2 text-[13px] font-medium text-slate-600 truncate num-tabular">
                {m.subtext}
              </p>
            </button>
          );
        })}
      </div>

      {/* Progress Bar Strip */}
      <div className="border-t border-slate-200/80 bg-slate-50/80 px-5 sm:px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm mb-2.5">
          <div className="flex flex-wrap items-center gap-2.5 text-slate-800 font-bold">
            <span>월간 이행 진행률</span>
            <span
              className={`num-tabular text-base font-extrabold ${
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
          <div className="flex flex-wrap items-center gap-3 text-[13px] font-bold num-tabular">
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
          className="h-3 w-full rounded-full bg-slate-200 overflow-hidden flex"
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
