import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  Eye,
  EyeOff,
  Repeat2,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import type { TeacherCheckStatus, TeacherRecord } from '../types/boan';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  buildHabitualNonCompliantReportText,
  buildHabitualNonCompliantStats,
  filterHabitualNonCompliantTeachers,
  getHabitualFilterLabel,
  type HabitualFilterKey,
} from '../utils/statsHelper';

interface HabitualNonCompliantSectionProps {
  month: string;
  teachers: TeacherRecord[];
  allTeachers: TeacherRecord[];
  onChangeMonth: (month: string) => void;
  onJumpToTeacherTab: (filter?: '전체' | TeacherCheckStatus) => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

const STATUS_STYLE_MAP: Record<
  TeacherCheckStatus,
  { text: string; bg: string; border: string }
> = {
  이행완료: {
    text: 'text-emerald-700',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
  },
  점수미달: {
    text: 'text-violet-700',
    bg: 'bg-violet-50',
    border: 'border-violet-300',
  },
  확인요청: {
    text: 'text-amber-800',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
  },
  미이행: {
    text: 'text-rose-700',
    bg: 'bg-rose-50',
    border: 'border-rose-300',
  },
  제외: {
    text: 'text-slate-600',
    bg: 'bg-slate-100',
    border: 'border-slate-200',
  },
};

export const HabitualNonCompliantSection: React.FC<
  HabitualNonCompliantSectionProps
> = ({
  month,
  teachers,
  allTeachers,
  onChangeMonth,
  onJumpToTeacherTab,
  onNotify,
}) => {
  const [filter, setFilter] = useState<HabitualFilterKey>('ge2');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [showReportPreview, setShowReportPreview] = useState<boolean>(false);
  const [copiedJustNow, setCopiedJustNow] = useState<boolean>(false);

  const summary = useMemo(
    () => buildHabitualNonCompliantStats(allTeachers, month, teachers),
    [allTeachers, month, teachers]
  );

  const filteredRows = useMemo(
    () => filterHabitualNonCompliantTeachers(summary.teachers, filter, searchQuery),
    [summary.teachers, filter, searchQuery]
  );

  const habitualReportText = useMemo(
    () =>
      buildHabitualNonCompliantReportText({
        summary,
        filter,
        filteredRows,
      }),
    [summary, filter, filteredRows]
  );

  const maxTrendIncomplete = useMemo(
    () =>
      Math.max(
        1,
        ...summary.monthlyNonCompliantTrend.map((pt) => pt.incomplete)
      ),
    [summary.monthlyNonCompliantTrend]
  );

  const periodRangeText = useMemo(() => {
    const months = summary.availableMonths;
    if (months.length === 0) return '누적 데이터 없음';
    if (months.length === 1) return `${months[0]} (1개월 누적)`;
    return `${months[0]} ~ ${months[months.length - 1]} (${months.length}개월 누적)`;
  }, [summary.availableMonths]);

  const handleCopyHabitualReport = async () => {
    const ok = await copyTextToClipboard(habitualReportText);
    if (ok) {
      setCopiedJustNow(true);
      setTimeout(() => setCopiedJustNow(false), 2200);
      onNotify(
        `습관적 미이행 보고서(${getHabitualFilterLabel(filter)} · ${filteredRows.length}명)를 복사했습니다.`
      );
    } else {
      setShowReportPreview(true);
      onNotify(
        '자동 복사가 차단되었습니다. 아래 보고서 미리보기에서 복사해 주세요.',
        'error'
      );
    }
  };

  const handleJumpToMonthTeacher = (
    targetMonth: string,
    targetStatus?: TeacherCheckStatus
  ) => {
    onChangeMonth(targetMonth);
    onJumpToTeacherTab(targetStatus === '미이행' ? '미이행' : '전체');
  };

  const filterOptions: Array<{
    key: HabitualFilterKey;
    label: string;
    count: number;
  }> = [
    { key: 'ge2', label: '2회 이상 미이행', count: summary.ge2Count },
    { key: 'ge3', label: '3회 이상 미이행', count: summary.ge3Count },
    { key: 'rate50', label: '미이행률 50% 이상', count: summary.rate50Count },
    { key: 'all', label: '전체 보기 (1회+)', count: summary.anyNonCompliantCount },
  ];

  return (
    <section
      aria-label="습관적 미이행 교원 통계"
      className="stats-print-section rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden"
    >
      {/* Section Header + Copy CTA */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-200">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 border border-rose-200/80 shrink-0 mt-0.5">
            <Repeat2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-[17px] font-extrabold text-slate-900 tracking-tight">
              습관적 미이행 교원 통계
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-medium text-slate-600 num-tabular">
              <span>분석 기간 {periodRangeText}</span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>기준: 교원명 + IP 주소 누적 집계</span>
            </div>
          </div>
        </div>

        <div className="print:hidden flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowReportPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showReportPreview ? (
              <EyeOff className="w-4 h-4 text-slate-600" />
            ) : (
              <Eye className="w-4 h-4 text-slate-600" />
            )}
            <span>{showReportPreview ? '미리보기 닫기' : '보고 미리보기'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyHabitualReport}
            className="inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-4 py-2 text-sm font-bold text-white hover:from-[#1D4ED8] hover:to-[#4338CA] shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedJustNow ? (
              <Check className="w-4 h-4" />
            ) : (
              <ClipboardCopy className="w-4 h-4" />
            )}
            <span>{copiedJustNow ? '복사 완료!' : '습관적 미이행 보고용 복사'}</span>
          </button>
        </div>
      </div>

      {/* Optional Report Preview Drawer */}
      {showReportPreview && (
        <div className="border-b border-slate-200 bg-slate-50/90 px-5 sm:px-6 py-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-800 num-tabular">
              습관적 미이행 보고용 텍스트 미리보기
              <span className="ml-2 text-xs font-semibold text-slate-500">
                ({getHabitualFilterLabel(filter)} · {filteredRows.length}명)
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyHabitualReport}
              className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <ClipboardCopy className="w-3.5 h-3.5" />
              전체 복사
            </button>
          </div>
          <pre className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 text-[13px] leading-relaxed text-slate-800 whitespace-pre-wrap font-sans num-tabular">
            {habitualReportText}
          </pre>
        </div>
      )}

      {/* 1-Month Accumulation Guidance Bar */}
      {summary.monthCount <= 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200/80 bg-blue-50/60 px-5 sm:px-6 py-3.5 text-sm">
          <div className="flex items-start sm:items-center gap-2.5 text-blue-950">
            <AlertCircle className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5 sm:mt-0" />
            <span className="font-semibold leading-snug">
              현재 시트에 1개 월({summary.availableMonths[0] || month}) 데이터만 누적되어 있습니다. 2개월 이상 이력이 쌓이면 반복·습관적 미이행 교원이 자동으로 추출됩니다.
            </span>
          </div>
          {filter !== 'all' && summary.anyNonCompliantCount > 0 && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="min-h-[36px] rounded-lg border border-blue-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#2563EB] hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              현재 월 미이행자 {summary.anyNonCompliantCount}명 보기
            </button>
          )}
        </div>
      )}

      {/* 4-Column Summary Strip (Clickable Filter Shortcuts) */}
      <div className="stats-kpi-grid grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 border-b border-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-bold text-slate-600">누적 분석 기간</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span
              className={`num-tabular text-2xl sm:text-[28px] font-extrabold leading-none ${
                summary.monthCount === 0 ? 'text-[#334155]' : 'text-slate-900'
              }`}
            >
              {summary.monthCount}
            </span>
            <span className="text-sm font-bold text-slate-600">개월</span>
          </div>
          <p className="mt-1.5 text-xs font-semibold text-slate-600 num-tabular">
            전체 분석 교원 {summary.totalTrackedTeachers}명 · 1회+ 미이행 {summary.anyNonCompliantCount}명
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFilter('ge2')}
          className={`p-4 sm:p-5 text-left transition-colors cursor-pointer ${
            filter === 'ge2' ? 'bg-rose-50/70' : 'hover:bg-slate-50/80'
          }`}
        >
          <div className="text-xs font-bold text-slate-700">2회 이상 미이행</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span
              className={`num-tabular text-2xl sm:text-[28px] font-extrabold leading-none ${
                summary.ge2Count === 0 ? 'text-[#334155]' : 'text-rose-600'
              }`}
            >
              {summary.ge2Count}
            </span>
            <span className="text-sm font-bold text-slate-600">명</span>
          </div>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            반복 미이행 관리 대상
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('ge3')}
          className={`p-4 sm:p-5 text-left transition-colors cursor-pointer ${
            filter === 'ge3' ? 'bg-rose-50/70' : 'hover:bg-slate-50/80'
          }`}
        >
          <div className="text-xs font-bold text-slate-700">3회 이상 미이행</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span
              className={`num-tabular text-2xl sm:text-[28px] font-extrabold leading-none ${
                summary.ge3Count === 0 ? 'text-[#334155]' : 'text-rose-700'
              }`}
            >
              {summary.ge3Count}
            </span>
            <span className="text-sm font-bold text-slate-600">명</span>
          </div>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            상습 미이행 집중 안내 대상
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('rate50')}
          className={`p-4 sm:p-5 text-left transition-colors cursor-pointer ${
            filter === 'rate50' ? 'bg-amber-50/70' : 'hover:bg-slate-50/80'
          }`}
        >
          <div className="text-xs font-bold text-slate-700">미이행률 50% 이상</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span
              className={`num-tabular text-2xl sm:text-[28px] font-extrabold leading-none ${
                summary.rate50Count === 0 ? 'text-[#334155]' : 'text-amber-700'
              }`}
            >
              {summary.rate50Count}
            </span>
            <span className="text-sm font-bold text-slate-600">명</span>
          </div>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            점검 대상 월 대비 절반 이상 미이행
          </p>
        </button>
      </div>

      {/* Monthly Non-Compliant Headcount Trend Visual */}
      {summary.monthlyNonCompliantTrend.length > 0 && (
        <div className="border-b border-slate-200 bg-slate-50/50 px-5 sm:px-6 py-4 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-rose-600 shrink-0" />
              <h3 className="text-sm font-extrabold text-slate-900">
                월별 미이행 인원 변화 추이
              </h3>
            </div>
            <span className="text-xs font-medium text-slate-600">
              월 카드를 클릭하면 상단 기준 월이 전환됩니다.
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {summary.monthlyNonCompliantTrend.map((pt) => {
              const isSelected = pt.month === month;
              const barPct =
                pt.incomplete > 0
                  ? Math.max(12, Math.round((pt.incomplete / maxTrendIncomplete) * 100))
                  : 0;

              return (
                <button
                  key={pt.month}
                  type="button"
                  onClick={() => onChangeMonth(pt.month)}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-blue-400 bg-white shadow-xs ring-1 ring-blue-200'
                      : 'border-slate-200/90 bg-white hover:border-blue-300 hover:bg-blue-50/30'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="num-tabular text-xs font-extrabold text-slate-800">
                      {pt.month}
                    </span>
                    {pt.deltaFromPrev !== null && (
                      <span
                        className={`num-tabular text-[11px] font-extrabold ${
                          pt.deltaFromPrev > 0
                            ? 'text-rose-600'
                            : pt.deltaFromPrev < 0
                              ? 'text-emerald-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {pt.deltaFromPrev > 0
                          ? `+${pt.deltaFromPrev}`
                          : pt.deltaFromPrev < 0
                            ? `${pt.deltaFromPrev}`
                            : '±0'}
                      </span>
                    )}
                  </div>

                  <div className="my-2.5 flex items-end gap-2">
                    <div className="h-12 w-3.5 rounded-md bg-slate-100 overflow-hidden flex items-end shrink-0">
                      <div
                        className={`w-full rounded-t-sm transition-all duration-300 ${
                          pt.incomplete === 0
                            ? 'bg-slate-300'
                            : isSelected
                              ? 'bg-[#2563EB]'
                              : 'bg-rose-500'
                        }`}
                        style={{ height: `${barPct}%` }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1 num-tabular">
                        <span
                          className={`text-xl font-extrabold leading-none ${
                            pt.incomplete === 0 ? 'text-[#334155]' : 'text-rose-600'
                          }`}
                        >
                          {pt.incomplete}
                        </span>
                        <span className="text-xs font-bold text-slate-600">명</span>
                      </div>
                      <div className="mt-0.5 text-[11px] font-bold text-slate-500 num-tabular">
                        {pt.incompleteRate.toFixed(1)}% · 대상 {pt.target}명
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Controls + Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white">
        <div
          className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200/80"
          role="group"
          aria-label="습관적 미이행 기준 필터"
        >
          {filterOptions.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`num-tabular text-xs font-extrabold ${
                    active
                      ? opt.count === 0
                        ? 'text-[#334155]'
                        : 'text-rose-600'
                      : opt.count === 0
                        ? 'text-[#334155]'
                        : 'text-slate-700'
                  }`}
                >
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div className="relative w-full md:w-64 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="이름 · IP · 월 · 사유 검색"
            aria-label="습관적 미이행 교원 검색"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-9 py-2 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2563EB] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="검색어 지우기"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Ranking Table or Natural Empty State */}
      {filteredRows.length === 0 ? (
        <div className="px-6 py-12 text-center space-y-3">
          {summary.anyNonCompliantCount === 0 ? (
            <>
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="text-[15px] font-extrabold text-slate-900">
                누적 기간 동안 미이행 이력이 없습니다
              </div>
              <p className="text-sm font-medium text-slate-600 max-w-md mx-auto">
                분석된 {summary.monthCount}개월 데이터에서 미이행 상태로 기록된 교원이 없습니다.
              </p>
            </>
          ) : searchQuery.trim() ? (
            <>
              <div className="text-[15px] font-extrabold text-slate-900">
                ‘{searchQuery.trim()}’에 해당하는 교원이 없습니다
              </div>
              <p className="text-sm font-medium text-slate-600">
                다른 이름이나 IP 주소로 검색하거나 필터 기준을 변경해 보세요.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                검색어 초기화
              </button>
            </>
          ) : (
            <>
              <div className="text-[15px] font-extrabold text-slate-900">
                ‘{getHabitualFilterLabel(filter)}’ 기준에 해당하는 교원이 없습니다
              </div>
              <p className="text-sm font-medium text-slate-600 max-w-lg mx-auto">
                {summary.monthCount <= 1
                  ? `현재 ${summary.availableMonths[0] || month} 1개월치 점검 데이터만 누적되어 있어 다회 반복 미이행자는 아직 집계되지 않습니다. 전체 보기로 전환하면 현재 월 미이행 교원(${summary.anyNonCompliantCount}명)을 바로 확인할 수 있습니다.`
                  : `누적 ${summary.monthCount}개월 기준 선택한 조건에 해당하는 교원이 없습니다. 전체 보기로 전환해 1회 이상 미이행 이력을 확인할 수 있습니다.`}
              </p>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
              >
                전체 보기 (1회 이상 · {summary.anyNonCompliantCount}명)
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-[#F1F5F9] border-b-2 border-slate-200 text-[13px] font-bold text-[#1E293B]">
              <tr>
                <th className="px-4 py-3.5 w-16 text-center">순위</th>
                <th className="px-4 py-3.5 min-w-[130px]">이름</th>
                <th className="px-4 py-3.5 min-w-[130px]">IP 주소</th>
                <th className="px-4 py-3.5 min-w-[195px]">누적 미이행 횟수 · 비율</th>
                <th className="px-4 py-3.5 min-w-[210px]">미이행 발생 월</th>
                <th className="px-5 py-3.5 min-w-[180px]">최근 메모 / 사유</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 text-sm">
              {filteredRows.map((row, idx) => {
                const rank = idx + 1;
                const isExpanded = expandedKey === row.key;
                const isHighRisk =
                  row.nonCompliantCount >= 3 ||
                  (row.targetMonthsCount >= 2 && row.nonCompliantRate >= 50);

                return (
                  <React.Fragment key={row.key}>
                    <tr
                      onClick={() =>
                        setExpandedKey((curr) => (curr === row.key ? null : row.key))
                      }
                      aria-expanded={isExpanded}
                      className={`min-h-[56px] transition-colors cursor-pointer ${
                        isExpanded
                          ? 'bg-blue-50/75 hover:bg-blue-50'
                          : 'odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/45'
                      }`}
                    >
                      {/* Rank */}
                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <span
                          className={`num-tabular text-[15px] font-extrabold ${
                            rank === 1
                              ? 'text-rose-600'
                              : rank <= 3
                                ? 'text-amber-700'
                                : 'text-[#334155]'
                          }`}
                        >
                          {rank}
                        </span>
                      </td>

                      {/* Name + Expand Chevron */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-[#2563EB] shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <div>
                            <div className="text-[15px] font-extrabold text-slate-900">
                              {row.name}
                            </div>
                            {row.department && (
                              <div className="text-xs font-medium text-slate-500">
                                {row.department}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* IP Address */}
                      <td className="px-4 py-3.5 whitespace-nowrap num-tabular font-bold text-slate-800">
                        {row.ipAddress || '-'}
                      </td>

                      {/* Cumulative Non-Compliant Count & Rate */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-baseline justify-between gap-2 num-tabular">
                          <div>
                            <span
                              className={`text-base font-extrabold ${
                                row.nonCompliantCount >= 3
                                  ? 'text-rose-700'
                                  : row.nonCompliantCount >= 2
                                    ? 'text-rose-600'
                                    : 'text-amber-700'
                              }`}
                            >
                              {row.nonCompliantCount}회
                            </span>
                            <span className="ml-1 text-xs font-bold text-slate-600">
                              / {row.targetMonthsCount}개월 중
                            </span>
                          </div>
                          <span
                            className={`text-xs font-extrabold ${
                              isHighRisk ? 'text-rose-600' : 'text-slate-700'
                            }`}
                          >
                            {row.nonCompliantRate.toFixed(1)}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              row.nonCompliantCount >= 3
                                ? 'bg-rose-600'
                                : row.nonCompliantCount >= 2
                                  ? 'bg-rose-500'
                                  : 'bg-amber-500'
                            }`}
                            style={{ width: `${Math.min(100, row.nonCompliantRate)}%` }}
                          />
                        </div>
                      </td>

                      {/* Non-Compliant Occurrence Month Badges */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.nonCompliantMonths.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleJumpToMonthTeacher(m, '미이행');
                              }}
                              title={`${m} 월간 교사망 미이행 화면으로 이동`}
                              className={`num-tabular inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-extrabold transition-colors cursor-pointer ${
                                m === month
                                  ? 'border-rose-400 bg-rose-100 text-rose-800 hover:bg-rose-200'
                                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              }`}
                            >
                              <span>{m}</span>
                            </button>
                          ))}
                        </div>
                      </td>

                      {/* Latest Memo / Reason */}
                      <td className="px-5 py-3.5 text-[13px] font-medium text-slate-700 max-w-[260px]">
                        <div className="truncate" title={row.latestMemo || ''}>
                          {row.latestMemo || (
                            <span className="text-slate-400">메모 없음</span>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Expandable Per-Teacher Monthly History Panel */}
                    {isExpanded && (
                      <tr className="bg-slate-50/90">
                        <td colSpan={6} className="px-5 sm:px-7 py-4 border-t border-blue-200/70">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-sm font-extrabold text-slate-900 num-tabular">
                                {row.name}
                                {row.ipAddress ? ` (${row.ipAddress})` : ''} 월별 점검 이력
                                <span className="ml-2 text-xs font-semibold text-slate-600">
                                  총 {row.totalMonthsCount}개월 기록 · 대상 {row.targetMonthsCount}개월
                                  {row.excludedMonthsCount > 0
                                    ? ` · 제외 ${row.excludedMonthsCount}개월`
                                    : ''}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setExpandedKey(null)}
                                className="text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                이력 닫기
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                              {row.monthlyHistory.map((entry) => {
                                const st = STATUS_STYLE_MAP[entry.status];
                                return (
                                  <div
                                    key={entry.month}
                                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="num-tabular text-sm font-extrabold text-slate-900">
                                        {entry.month}
                                      </span>
                                      <span
                                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-extrabold ${st.bg} ${st.text} ${st.border}`}
                                      >
                                        {entry.status}
                                      </span>
                                    </div>

                                    <div className="text-xs font-medium text-slate-600 space-y-1">
                                      <div className="num-tabular">
                                        독촉 발송:{' '}
                                        <strong className="text-slate-800">
                                          {entry.remindCount}회
                                        </strong>
                                      </div>
                                      <div className="text-slate-700 leading-relaxed">
                                        {entry.memo ? `사유: ${entry.memo}` : '기록된 메모 없음'}
                                      </div>
                                    </div>

                                    <div className="pt-1 border-t border-slate-100 flex justify-end">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleJumpToMonthTeacher(
                                            entry.month,
                                            entry.status
                                          )
                                        }
                                        className="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                                      >
                                        <span>해당 월 교사망 보기</span>
                                        <ArrowUpRight className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer Hint */}
      {filteredRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-3 border-t border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600 num-tabular">
          <span>
            표시 중: {filteredRows.length}명 ({getHabitualFilterLabel(filter)}) · 정렬: 누적 미이행 횟수순 → 최근 미이행 월순
          </span>
          <span>교원 행을 클릭하면 월별 상세 이력을 펼쳐볼 수 있습니다.</span>
        </div>
      )}
    </section>
  );
};
