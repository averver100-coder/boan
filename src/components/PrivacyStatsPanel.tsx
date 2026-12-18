import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  Flame,
  Info,
  LineChart,
  Search,
  Send,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  buildIntegerYAxisTicks,
  type PrivacyMonthlyTrendPoint,
  type PrivacyStatsBundle,
} from '../utils/privacyStatsHelper';
import { formatKoreanMonthLabel } from '../utils/statsHelper';

interface PrivacyStatsPanelProps {
  month: string;
  bundle: PrivacyStatsBundle;
  onChangeMonth: (month: string) => void;
  onJumpToPrivacyTab: () => void;
}

type ChartMode = 'bar' | 'line';

function formatDeltaBadge(
  delta: number | null,
  unit: string,
  hasPrevMonth: boolean,
  prevMonthKey: string
): { text: string; className: string } {
  if (!hasPrevMonth || delta === null) {
    return {
      text: `전월(${prevMonthKey}) 비교 데이터 없음`,
      className: 'text-slate-500',
    };
  }
  if (delta > 0) {
    return {
      text: `전월 대비 ▲ ${delta}${unit}`,
      className: 'text-rose-600 font-bold',
    };
  }
  if (delta < 0) {
    return {
      text: `전월 대비 ▼ ${Math.abs(delta)}${unit}`,
      className: 'text-emerald-600 font-bold',
    };
  }
  return {
    text: `전월(${prevMonthKey})과 동일`,
    className: 'text-slate-600 font-semibold',
  };
}

export const PrivacyStatsPanel: React.FC<PrivacyStatsPanelProps> = ({
  month,
  bundle,
  onChangeMonth,
  onJumpToPrivacyTab,
}) => {
  const { monthlyTrend, currentSummary, topRepeatTeachers } = bundle;
  const [chartMode, setChartMode] = useState<ChartMode>('bar');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showAllTeachers, setShowAllTeachers] = useState<boolean>(false);

  const filesDeltaMeta = formatDeltaBadge(
    currentSummary.filesDelta,
    '건',
    currentSummary.hasPrevMonth,
    currentSummary.prevMonthKey
  );
  const teachersDeltaMeta = formatDeltaBadge(
    currentSummary.teachersDelta,
    '명',
    currentSummary.hasPrevMonth,
    currentSummary.prevMonthKey
  );

  // Dual integer Y-axis scales (allowDecimals: false)
  const filesAxis = useMemo(() => {
    const maxFiles = Math.max(0, ...monthlyTrend.map((p) => p.totalFiles));
    return buildIntegerYAxisTicks(maxFiles, 4);
  }, [monthlyTrend]);

  const teachersAxis = useMemo(() => {
    const maxTeachers = Math.max(0, ...monthlyTrend.map((p) => p.teacherCount));
    return buildIntegerYAxisTicks(maxTeachers, 4);
  }, [monthlyTrend]);

  const filteredTopTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return topRepeatTeachers;
    return topRepeatTeachers.filter(
      (row) =>
        row.teacherName.toLowerCase().includes(q) ||
        row.ipAddress.toLowerCase().includes(q) ||
        row.latestStatus.toLowerCase().includes(q) ||
        row.months.some((m) => m.month.includes(q))
    );
  }, [topRepeatTeachers, searchQuery]);

  const displayedTopTeachers = showAllTeachers
    ? filteredTopTeachers
    : filteredTopTeachers.slice(0, 12);

  // SVG chart geometry
  const svgWidth = 760;
  const svgHeight = 290;
  const padLeft = 56;
  const padRight = 56;
  const padTop = 28;
  const padBottom = 42;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const getSlotCenterX = (idx: number, count: number): number => {
    if (count <= 1) return padLeft + plotW / 2;
    const step = plotW / count;
    return padLeft + step * idx + step / 2;
  };

  const getFilesY = (val: number): number => {
    const ratio = filesAxis.domainMax > 0 ? val / filesAxis.domainMax : 0;
    return padTop + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
  };

  const getTeachersY = (val: number): number => {
    const ratio = teachersAxis.domainMax > 0 ? val / teachersAxis.domainMax : 0;
    return padTop + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
  };

  const hoveredPoint: PrivacyMonthlyTrendPoint | null =
    hoveredIndex !== null && monthlyTrend[hoveredIndex]
      ? monthlyTrend[hoveredIndex]
      : null;

  const hoveredXRatio =
    hoveredIndex !== null && monthlyTrend.length > 0
      ? getSlotCenterX(hoveredIndex, monthlyTrend.length) / svgWidth
      : 0.5;

  const filesPolylinePoints = monthlyTrend
    .map(
      (pt, idx) =>
        `${getSlotCenterX(idx, monthlyTrend.length).toFixed(1)},${getFilesY(pt.totalFiles).toFixed(1)}`
    )
    .join(' ');

  const teachersPolylinePoints = monthlyTrend
    .map(
      (pt, idx) =>
        `${getSlotCenterX(idx, monthlyTrend.length).toFixed(1)},${getTeachersY(pt.teacherCount).toFixed(1)}`
    )
    .join(' ');

  const filesAreaPath = useMemo(() => {
    if (monthlyTrend.length < 2) return '';
    const firstX = getSlotCenterX(0, monthlyTrend.length);
    const lastX = getSlotCenterX(monthlyTrend.length - 1, monthlyTrend.length);
    const baselineY = padTop + plotH;
    const linePts = monthlyTrend
      .map(
        (pt, idx) =>
          `L ${getSlotCenterX(idx, monthlyTrend.length).toFixed(1)} ${getFilesY(pt.totalFiles).toFixed(1)}`
      )
      .join(' ');
    return `M ${firstX.toFixed(1)} ${baselineY} ${linePts} L ${lastX.toFixed(1)} ${baselineY} Z`;
  }, [monthlyTrend, filesAxis.domainMax]);

  const barSlotW =
    monthlyTrend.length > 0 ? Math.min(84, (plotW / Math.max(1, monthlyTrend.length)) * 0.62) : 48;
  const singleBarW = Math.max(14, Math.min(28, (barSlotW - 6) / 2));

  return (
    <div className="space-y-6 print:space-y-4">
      {/* 1. Top 4 KPI Summary Cards */}
      <section
        aria-label="개인정보보안 핵심 통계 요약"
        className="stats-print-card rounded-2xl border border-blue-200/80 bg-white shadow-xs overflow-hidden"
      >
        <div className="stats-kpi-grid grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
          {/* Card 1: 당월 미처리 총 건수 */}
          <div className="p-5 sm:p-6">
            <div className="text-sm font-bold text-slate-700">
              당월 미처리 총 건수 ({month})
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span
                className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                  currentSummary.totalFiles === 0 ? 'text-[#334155]' : 'text-[#2563EB]'
                }`}
              >
                {currentSummary.totalFiles.toLocaleString()}
              </span>
              <span className="text-sm font-bold text-slate-600">건</span>
            </div>
            <p className={`mt-2 text-[13px] num-tabular ${filesDeltaMeta.className}`}>
              {filesDeltaMeta.text}
            </p>
          </div>

          {/* Card 2: 당월 미처리 교원 수 */}
          <div className="p-5 sm:p-6">
            <div className="text-sm font-bold text-slate-700">당월 미처리 교원 수</div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span
                className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                  currentSummary.teacherCount === 0 ? 'text-[#334155]' : 'text-slate-900'
                }`}
              >
                {currentSummary.teacherCount}
              </span>
              <span className="text-sm font-bold text-slate-600">명</span>
            </div>
            <p className={`mt-2 text-[13px] num-tabular ${teachersDeltaMeta.className}`}>
              {teachersDeltaMeta.text}
            </p>
          </div>

          {/* Card 3: 안내 발송 / 조치 완료율 */}
          <div className="p-5 sm:p-6 bg-blue-50/40">
            <div className="text-sm font-bold text-blue-950">안내 발송 / 조치 완료율</div>
            <div className="mt-3 flex items-baseline gap-2 flex-wrap">
              <div className="flex items-baseline gap-0.5">
                <span
                  className={`num-tabular text-2xl sm:text-[28px] font-extrabold leading-none ${
                    currentSummary.notifiedPct === 0 ? 'text-[#334155]' : 'text-[#2563EB]'
                  }`}
                >
                  {currentSummary.notifiedPct.toFixed(1)}
                </span>
                <span className="text-xs font-bold text-blue-900">%</span>
              </div>
              <span className="text-slate-300 font-bold">/</span>
              <div className="flex items-baseline gap-0.5">
                <span
                  className={`num-tabular text-2xl sm:text-[28px] font-extrabold leading-none ${
                    currentSummary.resolvedPct === 0 ? 'text-[#334155]' : 'text-emerald-600'
                  }`}
                >
                  {currentSummary.resolvedPct.toFixed(1)}
                </span>
                <span className="text-xs font-bold text-emerald-800">%</span>
              </div>
            </div>
            <p className="mt-2 text-[13px] font-semibold text-blue-900/80 num-tabular">
              안내 {currentSummary.notifiedCount}/{currentSummary.teacherCount}명 · 조치{' '}
              {currentSummary.resolvedCount}/{currentSummary.teacherCount}명
            </p>
          </div>

          {/* Card 4: 연속 미처리 교원 수 */}
          <div
            className={`p-5 sm:p-6 ${
              currentSummary.consecutiveCount > 0 ? 'bg-rose-50/40' : ''
            }`}
          >
            <div
              className={`text-sm font-bold flex items-center gap-1.5 ${
                currentSummary.consecutiveCount > 0 ? 'text-rose-900' : 'text-slate-700'
              }`}
            >
              {currentSummary.consecutiveCount > 0 && (
                <Flame className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>연속 미처리 교원 수</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span
                className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                  currentSummary.consecutiveCount === 0
                    ? 'text-[#334155]'
                    : 'text-rose-600'
                }`}
              >
                {currentSummary.consecutiveCount}
              </span>
              <span className="text-sm font-bold text-slate-600">명</span>
            </div>
            <p
              className={`mt-2 text-[13px] font-medium truncate num-tabular ${
                currentSummary.consecutiveCount > 0 ? 'text-rose-700' : 'text-slate-600'
              }`}
              title={
                currentSummary.consecutiveTeacherNames.length > 0
                  ? `연속 미처리 대상: ${currentSummary.consecutiveTeacherNames.join(', ')}`
                  : undefined
              }
            >
              {currentSummary.consecutiveCount > 0
                ? `전월(${currentSummary.prevMonthKey}) 연속: ${currentSummary.consecutiveTeacherNames
                    .slice(0, 3)
                    .join(', ')}${
                    currentSummary.consecutiveTeacherNames.length > 3
                      ? ` 외 ${currentSummary.consecutiveTeacherNames.length - 3}명`
                      : ''
                  }`
                : currentSummary.hasPrevMonth
                  ? `전월(${currentSummary.prevMonthKey}) 연속 대상 없음`
                  : '전월 데이터 저장 시 자동 집계'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Monthly Trend Chart Section (Bar / Line Switcher) */}
      <section className="stats-print-card rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900 num-tabular">
                월별 개인정보 미처리 추이 ({monthlyTrend.length}개월)
              </h2>
              <p className="text-[13px] font-medium text-slate-600 mt-0.5">
                Monthly_Privacy 시트에 누적 저장된 월별 미처리 파일 건수(좌축)와 미처리 교원 수(우축)를 비교합니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap print:hidden">
            {/* Bar / Line Toggle */}
            <div
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80"
              role="group"
              aria-label="차트 유형 선택"
            >
              <button
                type="button"
                onClick={() => setChartMode('bar')}
                className={`inline-flex items-center gap-1.5 h-[32px] px-3 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  chartMode === 'bar'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                막대 차트
              </button>
              <button
                type="button"
                onClick={() => setChartMode('line')}
                className={`inline-flex items-center gap-1.5 h-[32px] px-3 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  chartMode === 'line'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <LineChart className="w-3.5 h-3.5" />
                꺾은선 추이
              </button>
            </div>

            <button
              type="button"
              onClick={onJumpToPrivacyTab}
              className="min-h-[36px] rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#2563EB] hover:bg-blue-100 transition-colors whitespace-nowrap cursor-pointer"
            >
              개인정보 미처리 탭
            </button>
          </div>
        </div>

        {/* Single-month info banner */}
        {monthlyTrend.length === 1 && (
          <div className="mx-5 sm:mx-6 mt-4 flex items-start gap-2.5 rounded-xl border border-blue-200/80 bg-blue-50/70 px-4 py-3 text-[13px] font-semibold text-blue-950">
            <Info className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            <span>
              현재 1개월치 데이터만 저장되어 있습니다. 다음 달 데이터가 추가되면 추이 비교가 표시됩니다.
            </span>
          </div>
        )}

        {monthlyTrend.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-slate-800">
                저장된 월말 개인정보 미처리 데이터가 없습니다.
              </p>
              <p className="text-[13px] font-medium text-slate-600">
                [개인정보 미처리] 탭에서 CSV/엑셀 파일을 업로드하면 Monthly_Privacy 시트에 자동 저장되어 통계가 표시됩니다.
              </p>
            </div>
            <button
              type="button"
              onClick={onJumpToPrivacyTab}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
            >
              개인정보 미처리 탭으로 이동
            </button>
          </div>
        ) : (
          <div className="p-5 sm:p-6 space-y-4">
            {/* Chart Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#2563EB]" />
                  미처리 총 파일 건수 (좌축 · 건)
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-500" />
                  미처리 교원 수 (우축 · 명)
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 print:hidden">
                월 막대/지점을 클릭하면 해당 기준 월로 전환됩니다.
              </span>
            </div>

            {/* Responsive Dual-Axis Integer SVG Chart with Interactive Hover Tooltip */}
            <div
              className="relative w-full"
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full h-[250px] sm:h-[290px] overflow-visible select-none"
                role="img"
                aria-label="월별 개인정보 미처리 파일 건수 및 교원 수 추이 차트"
              >
                <defs>
                  <linearGradient id="privacyFilesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563EB" stopOpacity="0.20" />
                    <stop offset="100%" stopColor="#2563EB" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {/* Horizontal Integer Gridlines (aligned with Left Y-axis integer ticks) */}
                {filesAxis.ticks.map((tickVal) => {
                  const y = getFilesY(tickVal);
                  return (
                    <g key={`left-grid-${tickVal}`}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={svgWidth - padRight}
                        y2={y}
                        stroke={tickVal === 0 ? '#CBD5E1' : '#E2E8F0'}
                        strokeDasharray={tickVal === 0 ? undefined : '4 4'}
                        strokeWidth={tickVal === 0 ? 1.2 : 1}
                      />
                      <text
                        x={padLeft - 10}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-[#2563EB] text-[11px] font-bold"
                      >
                        {tickVal.toLocaleString()}건
                      </text>
                    </g>
                  );
                })}

                {/* Right Integer Y-Axis Labels (미처리 교원 수, allowDecimals: false) */}
                {teachersAxis.ticks.map((tickVal) => {
                  const y = getTeachersY(tickVal);
                  return (
                    <text
                      key={`right-tick-${tickVal}`}
                      x={svgWidth - padRight + 10}
                      y={y + 4}
                      textAnchor="start"
                      className="fill-amber-600 text-[11px] font-bold"
                    >
                      {tickVal}명
                    </text>
                  );
                })}

                {/* BAR MODE */}
                {chartMode === 'bar' &&
                  monthlyTrend.map((pt, idx) => {
                    const cx = getSlotCenterX(idx, monthlyTrend.length);
                    const isCurrent = pt.month === month;
                    const isHovered = hoveredIndex === idx;
                    const baselineY = padTop + plotH;

                    const filesY = getFilesY(pt.totalFiles);
                    const filesH = Math.max(pt.totalFiles > 0 ? 4 : 0, baselineY - filesY);
                    const teachersY = getTeachersY(pt.teacherCount);
                    const teachersH = Math.max(
                      pt.teacherCount > 0 ? 4 : 0,
                      baselineY - teachersY
                    );

                    const leftBarX = cx - singleBarW - 3;
                    const rightBarX = cx + 3;

                    return (
                      <g
                        key={pt.month}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIndex(idx)}
                        onClick={() => onChangeMonth(pt.month)}
                      >
                        {/* Subtle column highlight */}
                        {(isHovered || isCurrent) && (
                          <rect
                            x={cx - Math.max(singleBarW + 14, 34)}
                            y={padTop - 8}
                            width={Math.max((singleBarW + 14) * 2, 68)}
                            height={plotH + 10}
                            rx={10}
                            fill={isHovered ? '#EFF6FF' : '#F8FAFC'}
                          />
                        )}

                        {/* Files Bar (Blue) */}
                        <rect
                          x={leftBarX}
                          y={baselineY - filesH}
                          width={singleBarW}
                          height={filesH}
                          rx={5}
                          fill={isHovered || isCurrent ? '#2563EB' : '#60A5FA'}
                          className="transition-all duration-200"
                        />
                        <text
                          x={leftBarX + singleBarW / 2}
                          y={baselineY - filesH - 6}
                          textAnchor="middle"
                          className="fill-[#1E40AF] text-[11px] font-extrabold"
                        >
                          {pt.totalFiles}
                        </text>

                        {/* Teachers Bar (Amber) */}
                        <rect
                          x={rightBarX}
                          y={baselineY - teachersH}
                          width={singleBarW}
                          height={teachersH}
                          rx={5}
                          fill={isHovered || isCurrent ? '#EA580C' : '#F59E0B'}
                          className="transition-all duration-200"
                        />
                        <text
                          x={rightBarX + singleBarW / 2}
                          y={baselineY - teachersH - 6}
                          textAnchor="middle"
                          className="fill-amber-700 text-[11px] font-extrabold"
                        >
                          {pt.teacherCount}
                        </text>

                        {/* X-axis Month Label */}
                        <text
                          x={cx}
                          y={baselineY + 20}
                          textAnchor="middle"
                          className={`text-[12px] ${
                            isCurrent
                              ? 'fill-[#2563EB] font-extrabold'
                              : 'fill-slate-700 font-bold'
                          }`}
                        >
                          {pt.month}
                        </text>
                        {isCurrent && (
                          <text
                            x={cx}
                            y={baselineY + 34}
                            textAnchor="middle"
                            className="fill-[#2563EB] text-[10px] font-bold"
                          >
                            현재 월
                          </text>
                        )}
                      </g>
                    );
                  })}

                {/* LINE MODE */}
                {chartMode === 'line' && (
                  <g>
                    {filesAreaPath && (
                      <path d={filesAreaPath} fill="url(#privacyFilesAreaGrad)" />
                    )}

                    {monthlyTrend.length >= 2 && (
                      <>
                        <polyline
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth={2.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={filesPolylinePoints}
                        />
                        <polyline
                          fill="none"
                          stroke="#F59E0B"
                          strokeWidth={2.5}
                          strokeDasharray="6 4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={teachersPolylinePoints}
                        />
                      </>
                    )}

                    {monthlyTrend.map((pt, idx) => {
                      const cx = getSlotCenterX(idx, monthlyTrend.length);
                      const fy = getFilesY(pt.totalFiles);
                      const ty = getTeachersY(pt.teacherCount);
                      const baselineY = padTop + plotH;
                      const isCurrent = pt.month === month;
                      const isHovered = hoveredIndex === idx;
                      const hitW = Math.max(
                        48,
                        plotW / Math.max(1, monthlyTrend.length)
                      );

                      return (
                        <g
                          key={pt.month}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredIndex(idx)}
                          onClick={() => onChangeMonth(pt.month)}
                        >
                          {/* Invisible wide hover target */}
                          <rect
                            x={cx - hitW / 2}
                            y={padTop - 8}
                            width={hitW}
                            height={plotH + 38}
                            fill="transparent"
                          />

                          {/* Vertical crosshair on hover */}
                          {isHovered && (
                            <line
                              x1={cx}
                              y1={padTop}
                              x2={cx}
                              y2={baselineY}
                              stroke="#94A3B8"
                              strokeDasharray="3 3"
                              strokeWidth={1.2}
                            />
                          )}

                          {/* Files node */}
                          <circle
                            cx={cx}
                            cy={fy}
                            r={isHovered || isCurrent ? 6 : 4.5}
                            fill="#2563EB"
                            stroke="#FFFFFF"
                            strokeWidth={2}
                          />
                          <text
                            x={cx}
                            y={fy - 10}
                            textAnchor="middle"
                            className="fill-[#1E40AF] text-[11px] font-extrabold"
                          >
                            {pt.totalFiles}건
                          </text>

                          {/* Teachers node */}
                          <circle
                            cx={cx}
                            cy={ty}
                            r={isHovered || isCurrent ? 5.5 : 4}
                            fill="#F59E0B"
                            stroke="#FFFFFF"
                            strokeWidth={2}
                          />
                          <text
                            x={cx}
                            y={Math.abs(ty - fy) < 18 ? ty + 17 : ty - 9}
                            textAnchor="middle"
                            className="fill-amber-700 text-[11px] font-extrabold"
                          >
                            {pt.teacherCount}명
                          </text>

                          {/* X-axis Month Label */}
                          <text
                            x={cx}
                            y={baselineY + 20}
                            textAnchor="middle"
                            className={`text-[12px] ${
                              isCurrent
                                ? 'fill-[#2563EB] font-extrabold'
                                : 'fill-slate-700 font-bold'
                            }`}
                          >
                            {pt.month}
                          </text>
                          {isCurrent && (
                            <text
                              x={cx}
                              y={baselineY + 34}
                              textAnchor="middle"
                              className="fill-[#2563EB] text-[10px] font-bold"
                            >
                              현재 월
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                )}
              </svg>

              {/* Floating Hover Tooltip */}
              {hoveredPoint && (
                <div
                  className="print:hidden pointer-events-none absolute top-2 z-20 w-56 rounded-xl border border-slate-200 bg-slate-900/95 px-3.5 py-3 text-xs text-white shadow-xl backdrop-blur-xs"
                  style={{
                    left:
                      hoveredXRatio > 0.65
                        ? `calc(${(hoveredXRatio * 100).toFixed(1)}% - 236px)`
                        : `calc(${(hoveredXRatio * 100).toFixed(1)}% + 14px)`,
                  }}
                >
                  <div className="flex items-center justify-between border-b border-white/15 pb-1.5 mb-2">
                    <span className="font-extrabold text-sm num-tabular">
                      {formatKoreanMonthLabel(hoveredPoint.month)}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-300 num-tabular">
                      {hoveredPoint.month}
                    </span>
                  </div>
                  <div className="space-y-1.5 num-tabular">
                    <div className="flex items-center justify-between">
                      <span className="text-blue-300 font-semibold">미처리 파일</span>
                      <span className="font-extrabold">
                        {hoveredPoint.totalFiles.toLocaleString()}건
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-amber-300 font-semibold">미처리 교원</span>
                      <span className="font-extrabold">{hoveredPoint.teacherCount}명</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sky-300 font-semibold">안내 완료</span>
                      <span className="font-bold">
                        {hoveredPoint.notifiedCount}명 ({hoveredPoint.notifiedPct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-300 font-semibold">조치 완료</span>
                      <span className="font-bold">
                        {hoveredPoint.resolvedCount}명 ({hoveredPoint.resolvedPct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-white/10">
                      <span className="text-rose-300 font-semibold">연속 미처리</span>
                      <span className="font-extrabold text-rose-300">
                        {hoveredPoint.consecutiveCount}명
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Compact Monthly Comparison Strip Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200/80">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[#F1F5F9] border-b border-slate-200 text-[#1E293B] font-bold">
                  <tr>
                    <th className="px-4 py-2.5">기준 월</th>
                    <th className="px-3 py-2.5 text-right">미처리 파일</th>
                    <th className="px-3 py-2.5 text-right">미처리 교원</th>
                    <th className="px-3 py-2.5 text-right">안내 완료</th>
                    <th className="px-3 py-2.5 text-right">조치 완료</th>
                    <th className="px-4 py-2.5 text-right">연속 미처리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {[...monthlyTrend].reverse().map((pt) => {
                    const isCurrent = pt.month === month;
                    return (
                      <tr
                        key={`summary-row-${pt.month}`}
                        onClick={() => onChangeMonth(pt.month)}
                        className={`cursor-pointer transition-colors ${
                          isCurrent
                            ? 'bg-blue-50/75 hover:bg-blue-100/70'
                            : 'odd:bg-white even:bg-slate-50/50 hover:bg-blue-50/40'
                        }`}
                      >
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="num-tabular font-extrabold text-slate-900">
                            {pt.month}
                          </span>
                          {isCurrent && (
                            <span className="ml-1.5 rounded-md bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-[#2563EB]">
                              선택 중
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right num-tabular font-extrabold text-[#2563EB]">
                          {pt.totalFiles.toLocaleString()}건
                        </td>
                        <td className="px-3 py-2.5 text-right num-tabular font-bold text-slate-900">
                          {pt.teacherCount}명
                        </td>
                        <td className="px-3 py-2.5 text-right num-tabular font-semibold text-slate-700">
                          {pt.notifiedCount}명 ({pt.notifiedPct.toFixed(1)}%)
                        </td>
                        <td className="px-3 py-2.5 text-right num-tabular font-semibold text-emerald-700">
                          {pt.resolvedCount}명 ({pt.resolvedPct.toFixed(1)}%)
                        </td>
                        <td className="px-4 py-2.5 text-right num-tabular font-bold">
                          <span
                            className={
                              pt.consecutiveCount > 0 ? 'text-rose-600' : 'text-slate-500'
                            }
                          >
                            {pt.consecutiveCount}명
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* 3. Bottom List: 최근 누적 미처리 빈도 상위 교원 */}
      <section className="stats-print-section rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200">
          <div className="flex items-start gap-2.5">
            <Users className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900 num-tabular">
                최근 누적 미처리 빈도 상위 교원 ({topRepeatTeachers.length}명)
              </h2>
              <p className="text-[13px] font-medium text-slate-600 mt-0.5">
                마스터 확정 이름 기준으로 누적 미처리 월 수와 총 미처리 건수가 높은 교원을 우선 표시합니다.
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-64 shrink-0 print:hidden">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="교원명 · IP · 상태 검색..."
              className="w-full h-[38px] rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-8 text-[13px] font-semibold text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-[#2563EB] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="검색어 지우기"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {displayedTopTeachers.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm font-medium text-slate-600">
            {searchQuery
              ? `'${searchQuery}' 검색 조건에 해당하는 교원이 없습니다.`
              : '누적된 개인정보 미처리 교원 기록이 없습니다.'}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-[#F1F5F9] border-b-2 border-slate-200 text-[13px] font-bold text-[#1E293B]">
                  <tr>
                    <th className="px-4 py-3.5 w-14 text-center">순위</th>
                    <th className="px-4 py-3.5 min-w-[140px]">교원명</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">IP 주소</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">누적 미처리 월</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">누적 총 건수</th>
                    <th className="px-4 py-3.5 min-w-[200px]">발생 월별 이력</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">최근 상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/75 text-sm">
                  {displayedTopTeachers.map((row, idx) => (
                    <tr
                      key={row.identityKey}
                      className="odd:bg-white even:bg-slate-50/50 hover:bg-blue-50/40 transition-colors"
                    >
                      <td className="px-4 py-3 text-center num-tabular font-extrabold text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-extrabold text-slate-900">
                            {row.teacherName}
                          </span>
                          {row.consecutiveMonths >= 2 && (
                            <span
                              className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[11px] font-bold num-tabular ${
                                row.consecutiveMonths >= 3
                                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                                  : 'border-amber-200 bg-amber-50 text-amber-800'
                              }`}
                            >
                              {row.consecutiveMonths}개월 연속
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 num-tabular text-xs font-semibold text-slate-600 whitespace-nowrap">
                        {row.ipAddress || '—'}
                      </td>
                      <td className="px-4 py-3 text-center num-tabular whitespace-nowrap">
                        <span
                          className={`font-extrabold ${
                            row.unprocessedMonthsCount >= 2
                              ? 'text-rose-600'
                              : 'text-slate-800'
                          }`}
                        >
                          {row.unprocessedMonthsCount}개월
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right num-tabular whitespace-nowrap">
                        <span className="font-extrabold text-[#2563EB]">
                          {row.totalUnprocessedFiles.toLocaleString()}건
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.months.slice(-4).map((m) => (
                            <button
                              key={`${row.identityKey}-${m.month}`}
                              type="button"
                              onClick={() => onChangeMonth(m.month)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold num-tabular transition-colors cursor-pointer ${
                                m.month === month
                                  ? 'border-blue-300 bg-blue-50 text-[#2563EB]'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50/50'
                              }`}
                              title={`${m.month} 미처리 ${m.count}건`}
                            >
                              <span>{m.month}</span>
                              <span className="text-slate-400">·</span>
                              <span>{m.count}건</span>
                            </button>
                          ))}
                          {row.months.length > 4 && (
                            <span className="text-[11px] font-semibold text-slate-500">
                              +{row.months.length - 4}개월
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {row.latestStatus === '조치 완료' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            조치 완료
                          </span>
                        ) : row.latestStatus === '안내 완료' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-bold text-[#2563EB]">
                            <Send className="w-3 h-3" />
                            안내 완료
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700">
                            <AlertCircle className="w-3.5 h-3.5" />
                            미안내
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredTopTeachers.length > 12 && (
              <div className="print:hidden flex items-center justify-center px-5 py-3 border-t border-slate-200 bg-slate-50/60">
                <button
                  type="button"
                  onClick={() => setShowAllTeachers((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {showAllTeachers ? (
                    <>
                      <TrendingDown className="w-3.5 h-3.5" />
                      상위 12명만 보기
                    </>
                  ) : (
                    <>
                      <TrendingUp className="w-3.5 h-3.5" />
                      전체 {filteredTopTeachers.length}명 모두 보기
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
