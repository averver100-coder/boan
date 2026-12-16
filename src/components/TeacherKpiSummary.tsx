import React, { useRef } from 'react';
import { FileSpreadsheet, FileUp, Users } from 'lucide-react';
import type { TeacherCheckStatus, TeacherRecord } from '../types/boan';

interface TeacherKpiSummaryProps {
  month: string;
  teachers: TeacherRecord[];
  activeFilter: '전체' | TeacherCheckStatus;
  onSelectFilter: (filter: '전체' | TeacherCheckStatus) => void;
  onSelectEsaFile?: (file: File) => void;
  onOpenRoster?: () => void;
  onOpenReport?: () => void;
  loading: boolean;
}

export const TeacherKpiSummary: React.FC<TeacherKpiSummaryProps> = ({
  month,
  teachers,
  activeFilter,
  onSelectFilter,
  onSelectEsaFile,
  onOpenRoster,
  onOpenReport,
  loading,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalCount = teachers.length;
  const excludedCount = teachers.filter((t) => t.status === '제외').length;
  const completedCount = teachers.filter((t) => t.status === '이행완료').length;
  const underScoreCount = teachers.filter((t) => t.status === '점수미달').length;
  const pendingCount = teachers.filter((t) => t.status === '확인요청').length;
  const incompleteCount = teachers.filter((t) => t.status === '미이행').length;
  const targetCount = Math.max(0, totalCount - excludedCount);

  const completedPct =
    targetCount > 0 ? Math.round((completedCount / targetCount) * 1000) / 10 : 0;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file && onSelectEsaFile) {
      onSelectEsaFile(file);
    }
  };

  if (loading) {
    return (
      <section className="shrink-0 w-full min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 animate-pulse space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="h-5 w-48 bg-slate-200 rounded" />
          <div className="flex gap-2">
            <div className="h-8 w-36 bg-slate-100 rounded-lg" />
            <div className="h-8 w-24 bg-slate-100 rounded-lg" />
            <div className="h-8 w-24 bg-slate-100 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5 space-y-2">
            <div className="h-10 w-28 bg-slate-200 rounded" />
            <div className="h-3 w-full bg-slate-200 rounded-full" />
          </div>
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-5 gap-2">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-16 rounded-xl bg-slate-100" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  const filterCards: Array<{
    key: '전체' | TeacherCheckStatus;
    label: string;
    value: number;
    labelClass: string;
    valueClass: string;
    activeClass: string;
    inactiveClass: string;
  }> = [
    {
      key: '전체',
      label: '전체',
      value: totalCount,
      labelClass: 'text-slate-600',
      valueClass: totalCount === 0 ? 'text-slate-600' : 'text-slate-900',
      activeClass: 'border-2 border-[#2563EB] bg-blue-50/85 shadow-2xs',
      inactiveClass: 'border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/80',
    },
    {
      key: '미이행',
      label: '미이행',
      value: incompleteCount,
      labelClass: incompleteCount > 0 ? 'text-rose-700' : 'text-slate-600',
      valueClass: incompleteCount === 0 ? 'text-slate-600' : 'text-rose-600',
      activeClass: 'border-2 border-rose-500 bg-rose-50 shadow-2xs',
      inactiveClass:
        incompleteCount > 0
          ? 'border border-rose-300 bg-rose-50/45 hover:border-rose-400 hover:bg-rose-50/85'
          : 'border border-slate-200 bg-white hover:border-rose-300 hover:bg-rose-50/40',
    },
    {
      key: '점수미달',
      label: '점수미달',
      value: underScoreCount,
      labelClass: underScoreCount > 0 ? 'text-violet-700' : 'text-slate-600',
      valueClass: underScoreCount === 0 ? 'text-slate-600' : 'text-violet-600',
      activeClass: 'border-2 border-violet-500 bg-violet-50 shadow-2xs',
      inactiveClass:
        underScoreCount > 0
          ? 'border border-violet-300 bg-violet-50/55 hover:border-violet-400 hover:bg-violet-50/90'
          : 'border border-slate-200 bg-white hover:border-violet-300 hover:bg-violet-50/40',
    },
    {
      key: '이행완료',
      label: '이행완료',
      value: completedCount,
      labelClass: completedCount > 0 ? 'text-emerald-700' : 'text-slate-600',
      valueClass: completedCount === 0 ? 'text-slate-600' : 'text-emerald-700',
      activeClass: 'border-2 border-emerald-500 bg-emerald-50 shadow-2xs',
      inactiveClass:
        completedCount > 0
          ? 'border border-emerald-200 bg-emerald-50/40 hover:border-emerald-300 hover:bg-emerald-50/80'
          : 'border border-slate-200 bg-white hover:border-emerald-200 hover:bg-emerald-50/40',
    },
    {
      key: '제외',
      label: '제외',
      value: excludedCount,
      labelClass: 'text-slate-600',
      valueClass: excludedCount === 0 ? 'text-slate-500' : 'text-slate-600',
      activeClass: 'border-2 border-slate-500 bg-slate-100 shadow-2xs',
      inactiveClass: 'border border-slate-200 bg-slate-100/50 hover:border-slate-300 hover:bg-slate-100',
    },
  ];

  return (
    <section
      aria-label="월간 교사망 통합 요약 및 상태 필터"
      className="shrink-0 w-full min-w-0 rounded-xl border border-slate-200/95 bg-white shadow-2xs overflow-hidden"
    >
      {/* Top Context Strip: Title + Upload / Report / Roster Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-2.5 border-b border-slate-100 bg-slate-50/70">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="font-display text-[15px] sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
            교원 · 개인PC 보안점검
          </h1>
          <span className="num-tabular text-xs font-bold text-[#2563EB] whitespace-nowrap shrink-0">
            {month}
          </span>
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() =>
                onSelectFilter(activeFilter === '확인요청' ? '전체' : '확인요청')
              }
              className={`text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeFilter === '확인요청'
                  ? 'text-amber-800 underline underline-offset-4'
                  : 'text-amber-700 hover:text-amber-900'
              }`}
            >
              · 확인요청 {pendingCount}명
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {onSelectEsaFile && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleFileChange}
                className="hidden"
                aria-label="내PC지키미 결과 엑셀 파일 선택"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 rounded-lg border border-blue-300 bg-blue-50/90 px-3 text-xs sm:text-[13px] font-bold text-[#1D4ED8] hover:bg-[#2563EB] hover:text-white hover:border-[#2563EB] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                title="내PC지키미 서버에서 내려받은 EsaCheckAgentList.xlsx 결과를 자동 파싱해 반영"
              >
                <FileUp className="w-3.5 h-3.5 shrink-0" />
                내PC지키미 결과 업로드 (.xlsx)
              </button>
            </>
          )}
          {onOpenReport && (
            <button
              type="button"
              onClick={onOpenReport}
              className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-[13px] font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="교육청·결재 보고용 증빙 요약표 미리보기 및 엑셀/PDF 출력"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              증빙 요약표
            </button>
          )}
          {onOpenRoster && (
            <button
              type="button"
              onClick={onOpenRoster}
              className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-[13px] font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              기준 명단
            </button>
          )}
        </div>
      </div>

      {/* Unified Hero Metrics + 5 Clickable Status Filter Cards */}
      <div className="px-4 sm:px-5 py-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-center">
        {/* Left Hero Impact: Monthly Completion Rate + Thick Progress Bar */}
        <div className="lg:col-span-5 min-w-0 space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <span
                className={`num-tabular text-3xl sm:text-4xl font-extrabold tracking-tight leading-none ${
                  completedPct === 0
                    ? 'text-slate-700'
                    : completedPct >= 100
                      ? 'text-[#059669]'
                      : 'text-[#2563EB]'
                }`}
              >
                {completedPct.toFixed(1)}%
              </span>
              <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                월간 이행률
              </span>
            </div>
            <span className="num-tabular text-xs sm:text-[13px] font-bold text-slate-700 whitespace-nowrap">
              <strong className="text-slate-900">{completedCount}</strong> / {targetCount}명 완료
            </span>
          </div>

          <div
            className="h-3 w-full rounded-full bg-slate-200/90 overflow-hidden"
            role="progressbar"
            aria-valuenow={Math.round(completedPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="월간 교사망 이행률"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                completedPct >= 100
                  ? 'bg-[#059669]'
                  : 'bg-gradient-to-r from-[#2563EB] to-[#4F46E5]'
              }`}
              style={{ width: `${Math.min(100, completedPct)}%` }}
            />
          </div>
        </div>

        {/* Right: 5 Clickable Status Filter Cards */}
        <div
          className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-5 gap-2"
          role="tablist"
          aria-label="교사망 상태 필터"
        >
          {filterCards.map((card) => {
            const isSelected = activeFilter === card.key;
            return (
              <button
                key={card.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() =>
                  onSelectFilter(
                    card.key !== '전체' && isSelected ? '전체' : card.key
                  )
                }
                className={`rounded-xl px-3 py-2.5 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                  isSelected ? card.activeClass : card.inactiveClass
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`text-xs font-bold whitespace-nowrap ${card.labelClass}`}>
                    {card.label}
                  </span>
                  {isSelected && (
                    <span className="text-[10px] font-extrabold text-slate-600 whitespace-nowrap">
                      선택
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-0.5 num-tabular">
                  <span className={`text-xl sm:text-[22px] font-extrabold leading-none ${card.valueClass}`}>
                    {card.value}
                  </span>
                  <span className="text-xs font-bold text-slate-500">명</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
