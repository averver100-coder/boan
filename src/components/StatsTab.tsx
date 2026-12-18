import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Eye,
  EyeOff,
  Monitor,
  Printer,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  PrivacyTrackingRecord,
  StudentZoneRecord,
  TeacherCheckStatus,
  TeacherMasterRecord,
  TeacherRecord,
} from '../types/boan';
import {
  extractAllPrivacyTrackingByMonthFromResponse,
  extractPrivacyTrackingFromResponse,
  gasGet,
} from '../utils/api.js';
import { copyTextToClipboard } from '../utils/clipboard';
import { buildPrivacyStatsBundle } from '../utils/privacyStatsHelper';
import {
  loadLocalPrivacyTracking,
  mergePrivacyTrackingMaps,
} from '../utils/privacyTrackingStore';
import { HabitualNonCompliantSection } from './HabitualNonCompliantSection';
import { PrivacyStatsPanel } from './PrivacyStatsPanel';
import {
  buildExclusionReasonStats,
  buildExecutiveReportText,
  buildStudentQuarterlyTrend,
  buildStudentStaffStats,
  buildTeacherMonthlyTrend,
  buildTeacherRemindBuckets,
  formatKoreanMonthLabel,
  formatKoreanQuarterLabel,
  getExecutiveReportScopeLabel,
  summarizeStudentZones,
  summarizeTeachers,
  type ExecutiveReportScope,
} from '../utils/statsHelper';

interface StatsTabProps {
  month: string;
  quarter: string;
  teachers: TeacherRecord[];
  allTeachers: TeacherRecord[];
  masterTeachers?: TeacherMasterRecord[];
  zones: StudentZoneRecord[];
  allZones: StudentZoneRecord[];
  privacyTrackingByMonth?: Record<string, Record<string, PrivacyTrackingRecord>>;
  onServerPrivacySynced?: (
    month: string,
    monthMap: Record<string, PrivacyTrackingRecord>,
    allMonthsMap?: Record<string, Record<string, PrivacyTrackingRecord>>
  ) => void;
  loading: boolean;
  reportScope?: ExecutiveReportScope;
  onChangeReportScope?: (scope: ExecutiveReportScope) => void;
  onChangeMonth: (month: string) => void;
  onChangeQuarter: (quarter: string) => void;
  onJumpToTeacherTab: (filter?: '전체' | TeacherCheckStatus) => void;
  onJumpToPrivacyTab?: () => void;
  onJumpToStudentTab: () => void;
  onRefresh: () => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

type StatsSubTab = 'teacher' | 'privacy' | 'student';

export const StatsTab: React.FC<StatsTabProps> = ({
  month,
  quarter,
  teachers,
  allTeachers,
  masterTeachers = [],
  zones,
  allZones,
  privacyTrackingByMonth = {},
  onServerPrivacySynced,
  loading,
  reportScope: controlledReportScope,
  onChangeReportScope,
  onChangeMonth,
  onChangeQuarter,
  onJumpToTeacherTab,
  onJumpToPrivacyTab,
  onJumpToStudentTab,
  onRefresh,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<StatsSubTab>('teacher');
  const [internalReportScope, setInternalReportScope] =
    useState<ExecutiveReportScope>('combined_privacy');
  const reportScope = controlledReportScope ?? internalReportScope;
  const setReportScope = (nextScope: ExecutiveReportScope) => {
    setInternalReportScope(nextScope);
    onChangeReportScope?.(nextScope);
  };
  const [showReportPreview, setShowReportPreview] = useState<boolean>(false);
  const [copiedJustNow, setCopiedJustNow] = useState<boolean>(false);
  const [printedAt, setPrintedAt] = useState<string>('');
  const [fetchedPrivacyByMonth, setFetchedPrivacyByMonth] = useState<
    Record<string, Record<string, PrivacyTrackingRecord>>
  >({});

  // Cleanup any stats print state if component unmounts while printing
  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-stats-view');
      document.getElementById('boan-stats-print-page')?.remove();
    };
  }, []);

  // Silently fetch latest Monthly_Privacy rows across all months so StatsTab always shows up-to-date numbers
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await gasGet('getMonthlyPrivacy', { month, includeAll: 'true' });
        if (cancelled || !res || res.status === 'error' || res.ok === false) return;
        const allByMonth = extractAllPrivacyTrackingByMonthFromResponse(res) as Record<
          string,
          Record<string, PrivacyTrackingRecord>
        >;
        if (cancelled || Object.keys(allByMonth).length === 0) return;
        setFetchedPrivacyByMonth(allByMonth);
        const curMap =
          allByMonth[month] ||
          (extractPrivacyTrackingFromResponse(res, month) as Record<
            string,
            PrivacyTrackingRecord
          >);
        const mergedCur = mergePrivacyTrackingMaps(curMap, loadLocalPrivacyTracking(month));
        onServerPrivacySynced?.(month, mergedCur, allByMonth);
      } catch {
        // Older GAS deployments without getMonthlyPrivacy gracefully fall back to getAllData + localStorage
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month]);

  // Combine parent-supplied and freshly fetched Monthly_Privacy maps
  const combinedPrivacyByMonth = useMemo(() => {
    const merged: Record<string, Record<string, PrivacyTrackingRecord>> = {
      ...privacyTrackingByMonth,
    };
    Object.entries(fetchedPrivacyByMonth).forEach(([mKey, map]) => {
      merged[mKey] = mergePrivacyTrackingMaps(merged[mKey] || {}, map);
    });
    return merged;
  }, [privacyTrackingByMonth, fetchedPrivacyByMonth]);

  // Privacy security analytics (Monthly_Privacy)
  const privacyBundle = useMemo(
    () =>
      buildPrivacyStatsBundle({
        currentMonth: month,
        serverAllMonthsMap: combinedPrivacyByMonth,
        masterTeachers,
        teachers,
        allTeachers,
      }),
    [month, combinedPrivacyByMonth, masterTeachers, teachers, allTeachers]
  );

  // Teacher analytics
  const teacherSummary = useMemo(() => summarizeTeachers(teachers), [teachers]);
  const remindBuckets = useMemo(() => buildTeacherRemindBuckets(teachers), [teachers]);
  const exclusionStats = useMemo(() => buildExclusionReasonStats(teachers), [teachers]);
  const monthlyTrend = useMemo(
    () => buildTeacherMonthlyTrend(allTeachers, month, teachers),
    [allTeachers, month, teachers]
  );

  // Student analytics
  const studentSummary = useMemo(() => summarizeStudentZones(zones), [zones]);
  const staffStats = useMemo(() => buildStudentStaffStats(zones), [zones]);
  const incompleteZones = useMemo(
    () =>
      zones
        .filter((z) => z.checkedCount < z.totalCount)
        .sort(
          (a, b) =>
            Math.max(0, b.totalCount - b.checkedCount) -
            Math.max(0, a.totalCount - a.checkedCount)
        ),
    [zones]
  );
  const quarterlyTrend = useMemo(
    () => buildStudentQuarterlyTrend(allZones, quarter, zones),
    [allZones, quarter, zones]
  );

  const privacyExecutiveInput = useMemo(
    () => ({
      totalFiles: privacyBundle.currentSummary.totalFiles,
      teacherCount: privacyBundle.currentSummary.teacherCount,
      notifiedCount: privacyBundle.currentSummary.notifiedCount,
      resolvedCount: privacyBundle.currentSummary.resolvedCount,
      notifiedPct: privacyBundle.currentSummary.notifiedPct,
      resolvedPct: privacyBundle.currentSummary.resolvedPct,
      consecutiveCount: privacyBundle.currentSummary.consecutiveCount,
      consecutiveTeacherNames: privacyBundle.currentSummary.consecutiveTeacherNames,
      hasPrevMonth: privacyBundle.currentSummary.hasPrevMonth,
      prevMonthKey: privacyBundle.currentSummary.prevMonthKey,
      filesDelta: privacyBundle.currentSummary.filesDelta,
      teachersDelta: privacyBundle.currentSummary.teachersDelta,
      topTeachers: privacyBundle.topRepeatTeachers.slice(0, 5),
    }),
    [privacyBundle]
  );

  // Report summary text
  const reportText = useMemo(
    () =>
      buildExecutiveReportText({
        month,
        quarter,
        teachers,
        zones,
        scope: reportScope,
        privacySummary: privacyExecutiveInput,
      }),
    [month, quarter, teachers, zones, reportScope, privacyExecutiveInput]
  );

  const handleCopyReport = async (scopeOverride?: ExecutiveReportScope) => {
    const activeScope = scopeOverride ?? reportScope;
    const text =
      scopeOverride && scopeOverride !== reportScope
        ? buildExecutiveReportText({
            month,
            quarter,
            teachers,
            zones,
            scope: activeScope,
            privacySummary: privacyExecutiveInput,
          })
        : reportText;

    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedJustNow(true);
      setTimeout(() => setCopiedJustNow(false), 2200);
      const label = getExecutiveReportScopeLabel(activeScope, month, quarter);
      onNotify(`${label} 요약 텍스트를 클립보드에 복사했습니다.`);
    } else {
      setShowReportPreview(true);
      onNotify('자동 복사가 차단되었습니다. 아래 보고서 미리보기에서 복사해 주세요.', 'error');
    }
  };

  const handlePrintStats = () => {
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    setPrintedAt(stamp);

    const prevTitle = document.title;
    const printTitle =
      subTab === 'privacy'
        ? `보안ON_월말_개인정보보안_통계_${month}`
        : subTab === 'teacher'
          ? `보안ON_월간_교사망_통계_${month}`
          : `보안ON_분기별_학생망_통계_${quarter}`;
    document.title = printTitle;
    document.body.classList.remove('printing-official-report');
    document.body.classList.add('printing-stats-view');

    // Default to A4 landscape for wide statistical charts and 4-column KPI cards
    document.getElementById('boan-stats-print-page')?.remove();
    const pageStyle = document.createElement('style');
    pageStyle.id = 'boan-stats-print-page';
    pageStyle.media = 'print';
    pageStyle.textContent = '@page { size: A4 landscape; margin: 10mm; }';
    document.head.appendChild(pageStyle);

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      document.title = prevTitle;
      document.body.classList.remove('printing-stats-view');
      document.getElementById('boan-stats-print-page')?.remove();
    };

    window.addEventListener('afterprint', cleanup, { once: true });

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        try {
          window.print();
        } catch {
          cleanup();
          onNotify(
            '현재 환경에서는 인쇄 창을 열 수 없습니다. 브라우저의 인쇄(Ctrl+P) 기능을 이용해 주세요.',
            'error'
          );
          return;
        }
        setTimeout(cleanup, 1500);
      });
    });
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 animate-pulse space-y-4">
          <div className="flex flex-wrap justify-between gap-4">
            <div className="h-12 w-72 bg-slate-200 rounded-xl" />
            <div className="h-11 w-48 bg-slate-200 rounded-xl" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 bg-slate-100 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 h-64 animate-pulse bg-slate-50" />
      </div>
    );
  }

  const unremindedBucket = remindBuckets[0];

  const statsPrintHeading =
    subTab === 'privacy'
      ? `보안ON 월말 개인정보보안 통계 (${month} 기준)`
      : subTab === 'teacher'
        ? `보안ON 월간 교사망 통계 (${month} 기준)`
        : `보안ON 분기별 학생망 통계 (${quarter} 기준)`;

  return (
    <div id="stats-print-root" className="space-y-6 print:space-y-4">
      {/* Print-Only Formal Header (Visible exclusively in PDF / Print) */}
      <header className="stats-print-header hidden print:flex items-end justify-between gap-4 border-b-2 border-slate-900 pb-3 mb-2">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight num-tabular">
            {statsPrintHeading}
          </h1>
          <p className="mt-0.5 text-xs font-semibold text-slate-600">
            상일미디어고등학교 · 보안ON 정보보안 점검 관리시스템
          </p>
        </div>
        <div className="text-right text-xs font-bold text-slate-700 num-tabular shrink-0">
          출력일시: {printedAt || `${month}`}
        </div>
      </header>

      {/* Top Control Bar: Sub-Tab Switcher (Teacher / Privacy / Student) + Scope / Preview / PDF / Refresh */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden print:hidden">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 px-4 sm:px-5 py-3">
          {/* Sub-tab Switcher */}
          <div
            className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80 self-start shrink-0"
            role="tablist"
            aria-label="통계 영역 전환"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'teacher'}
              onClick={() => setSubTab('teacher')}
              className={`inline-flex items-center gap-1.5 h-[38px] px-3.5 rounded-lg text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'teacher'
                  ? 'bg-gradient-to-r from-[#2563EB] to-[#4F46E5] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#2563EB] hover:bg-white/80'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>교사망 통계</span>
              <span
                className={`num-tabular rounded-full px-2 py-0.5 text-xs font-extrabold ${
                  subTab === 'teacher'
                    ? 'bg-white/20 text-white'
                    : teacherSummary.completedPct === 0
                      ? 'bg-slate-200 text-[#334155]'
                      : 'bg-blue-100 text-[#2563EB]'
                }`}
              >
                {teacherSummary.completedPct.toFixed(1)}%
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'privacy'}
              onClick={() => setSubTab('privacy')}
              className={`inline-flex items-center gap-1.5 h-[38px] px-3.5 rounded-lg text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'privacy'
                  ? 'bg-gradient-to-r from-[#2563EB] to-[#4F46E5] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#2563EB] hover:bg-white/80'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>개인정보보안 통계</span>
              <span
                className={`num-tabular rounded-full px-2 py-0.5 text-xs font-extrabold ${
                  subTab === 'privacy'
                    ? 'bg-white/20 text-white'
                    : privacyBundle.currentSummary.totalFiles === 0
                      ? 'bg-slate-200 text-[#334155]'
                      : 'bg-blue-100 text-[#2563EB]'
                }`}
              >
                {privacyBundle.currentSummary.totalFiles.toLocaleString()}건
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'student'}
              onClick={() => setSubTab('student')}
              className={`inline-flex items-center gap-1.5 h-[38px] px-3.5 rounded-lg text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'student'
                  ? 'bg-gradient-to-r from-[#059669] to-[#0D9488] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#059669] hover:bg-white/80'
              }`}
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>학생망 통계</span>
              <span
                className={`num-tabular rounded-full px-2 py-0.5 text-xs font-extrabold ${
                  subTab === 'student'
                    ? 'bg-white/20 text-white'
                    : studentSummary.completionRate === 0
                      ? 'bg-slate-200 text-[#334155]'
                      : 'bg-emerald-100 text-[#059669]'
                }`}
              >
                {studentSummary.completionRate.toFixed(1)}%
              </span>
            </button>
          </div>

          {/* Right Controls: Report Scope Dropdown + Preview Toggle + Refresh */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
            <select
              value={reportScope}
              onChange={(e) => setReportScope(e.target.value as ExecutiveReportScope)}
              aria-label="보고서 범위 선택"
              className="h-[38px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-[13px] font-bold text-slate-800 focus:bg-white focus:border-[#2563EB] focus:outline-none whitespace-nowrap shrink-0 cursor-pointer"
            >
              <option value="combined_privacy">통합 보고 (교사망+개인정보+학생망)</option>
              <option value="teacher_privacy">교사망 + 개인정보 ({month})</option>
              <option value="privacy">개인정보보안 단독 ({month})</option>
              <option value="combined">통합 보고 (교사망+학생망)</option>
              <option value="teacher">교사망 단독 ({month})</option>
              <option value="student">학생망 단독 ({quarter})</option>
            </select>

            <button
              type="button"
              onClick={() => setShowReportPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 h-[38px] rounded-xl border border-slate-300 bg-white px-3.5 text-[13px] font-bold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showReportPreview ? (
                <EyeOff className="w-4 h-4 text-slate-600 shrink-0" />
              ) : (
                <Eye className="w-4 h-4 text-slate-600 shrink-0" />
              )}
              <span>{showReportPreview ? '미리보기 닫기' : '보고서 미리보기'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintStats}
              className="inline-flex items-center gap-1.5 h-[38px] rounded-xl bg-[#2563EB] px-3.5 text-[13px] font-bold text-white hover:bg-[#1D4ED8] shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="현재 선택한 통계 화면을 A4 가로 규격 PDF로 저장하거나 인쇄합니다."
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>통계 PDF 출력</span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center justify-center h-[38px] w-[38px] rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors shrink-0 cursor-pointer"
              title="통계 데이터 새로고침"
              aria-label="통계 데이터 새로고침"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Collapsible Executive Report Text Preview */}
        {showReportPreview && (
          <div className="border-t border-slate-200 bg-slate-50/90 px-4 sm:px-5 py-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-800">
                부장 보고용 요약 텍스트 미리보기
                <span className="ml-2 text-xs font-semibold text-slate-500">
                  ({formatKoreanMonthLabel(month)} · {formatKoreanQuarterLabel(quarter)} 기준)
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyReport()}
                className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                {copiedJustNow ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" />
                )}
                <span>{copiedJustNow ? '복사 완료!' : '전체 복사'}</span>
              </button>
            </div>
            <pre className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 text-[13px] leading-relaxed text-slate-800 whitespace-pre-wrap font-sans num-tabular">
              {reportText}
            </pre>

            {(reportScope === 'combined_privacy' ||
              reportScope === 'teacher_privacy' ||
              reportScope === 'privacy') && (
              <div className="rounded-xl border border-blue-200/80 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                    월말 개인정보 미처리 점검 현황 미리보기 ({formatKoreanMonthLabel(month)})
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-bold num-tabular text-slate-700">
                    <span>
                      총 미처리{' '}
                      <strong className="text-rose-700">
                        {privacyBundle.currentSummary.totalFiles.toLocaleString()}건
                      </strong>
                      {privacyBundle.currentSummary.filesDelta !== null && (
                        <span
                          className={`ml-1 ${
                            privacyBundle.currentSummary.filesDelta > 0
                              ? 'text-rose-600'
                              : privacyBundle.currentSummary.filesDelta < 0
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                          }`}
                        >
                          (
                          {privacyBundle.currentSummary.filesDelta > 0
                            ? `▲${privacyBundle.currentSummary.filesDelta.toLocaleString()}건`
                            : privacyBundle.currentSummary.filesDelta < 0
                              ? `▼${Math.abs(privacyBundle.currentSummary.filesDelta).toLocaleString()}건`
                              : '전월 동일'}
                          )
                        </span>
                      )}
                    </span>
                    <span className="text-slate-300">|</span>
                    <span>
                      미처리 교원{' '}
                      <strong className="text-slate-900">
                        {privacyBundle.currentSummary.teacherCount}명
                      </strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span>
                      안내 발송{' '}
                      <strong className="text-[#2563EB]">
                        {privacyBundle.currentSummary.notifiedCount}명
                      </strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span>
                      조치 완료{' '}
                      <strong className="text-emerald-700">
                        {privacyBundle.currentSummary.resolvedCount}명
                      </strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span>
                      연속 미처리{' '}
                      <strong className="text-amber-700">
                        {privacyBundle.currentSummary.consecutiveCount}명
                      </strong>
                    </span>
                  </div>
                </div>

                {privacyBundle.currentMonthRows.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="px-2.5 py-2 text-center w-12">순위</th>
                          <th className="px-2.5 py-2">교원명</th>
                          <th className="px-2.5 py-2">IP 주소</th>
                          <th className="px-2.5 py-2 text-right">미처리 건수</th>
                          <th className="px-2.5 py-2 text-right">처리율</th>
                          <th className="px-2.5 py-2 text-center">안내/조치 상태</th>
                          <th className="px-2.5 py-2">비고(메모)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80">
                        {privacyBundle.currentMonthRows.map((row) => (
                          <tr
                            key={`${row.rank}-${row.ipAddress}-${row.teacherName}`}
                            className="odd:bg-white even:bg-slate-50/50"
                          >
                            <td className="px-2.5 py-2 text-center font-bold num-tabular text-slate-700">
                              {row.rank}
                            </td>
                            <td className="px-2.5 py-2 font-bold text-slate-900 whitespace-nowrap">
                              {row.teacherName}
                              {row.consecutiveMonths >= 2 && (
                                <span className="ml-1.5 inline-block rounded border border-amber-300 bg-amber-50 px-1 py-0 text-[10px] font-extrabold text-amber-800">
                                  {row.consecutiveMonths}개월 연속
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2 num-tabular text-slate-600 whitespace-nowrap">
                              {row.ipAddress || '—'}
                            </td>
                            <td className="px-2.5 py-2 text-right font-extrabold num-tabular text-rose-700 whitespace-nowrap">
                              {row.unprocessedCount.toLocaleString()}건
                            </td>
                            <td className="px-2.5 py-2 text-right font-bold num-tabular text-slate-700 whitespace-nowrap">
                              {row.completionRate.toFixed(1)}%
                            </td>
                            <td className="px-2.5 py-2 text-center whitespace-nowrap">
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-bold ${
                                  row.actionStatusLabel === '조치 완료'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : row.actionStatusLabel === '안내 완료'
                                      ? 'bg-blue-50 text-[#2563EB] border-blue-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-300'
                                }`}
                              >
                                {row.actionStatusLabel}
                              </span>
                            </td>
                            <td className="px-2.5 py-2 text-slate-600">{row.memo || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-slate-500">
                    {month} 기준 저장된 개인정보 미처리 대상 교원이 없습니다.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* TAB 2: PRIVACY SECURITY STATISTICS (Monthly_Privacy)                  */}
      {/* ===================================================================== */}
      {subTab === 'privacy' && (
        <PrivacyStatsPanel
          month={month}
          bundle={privacyBundle}
          onChangeMonth={onChangeMonth}
          onJumpToPrivacyTab={() => onJumpToPrivacyTab?.()}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 1: TEACHER NETWORK STATISTICS (Blue / Indigo Theme)               */}
      {/* ===================================================================== */}
      {subTab === 'teacher' && (
        <div className="space-y-6 print:space-y-4">
          {/* 1-A. Key Summary KPI Strip */}
          <section
            aria-label="교사망 핵심 통계 요약"
            className="stats-print-card rounded-2xl border border-blue-200/80 bg-white shadow-xs overflow-hidden"
          >
            <div className="stats-kpi-grid grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">
                  점검 대상 인원 ({month})
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      teacherSummary.target === 0 ? 'text-[#334155]' : 'text-slate-900'
                    }`}
                  >
                    {teacherSummary.target}
                  </span>
                  <span className="text-sm font-bold text-slate-600">명</span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  전체 등록 {teacherSummary.total}명 · 제외 {teacherSummary.excluded}명
                </p>
              </div>

              <div className="p-5 sm:p-6 bg-blue-50/40">
                <div className="text-sm font-bold text-blue-950">이행완료율</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      teacherSummary.completedPct === 0
                        ? 'text-[#334155]'
                        : 'text-[#2563EB]'
                    }`}
                  >
                    {teacherSummary.completedPct.toFixed(1)}
                  </span>
                  <span className="text-sm font-bold text-blue-900">%</span>
                </div>
                <p className="mt-2 text-[13px] font-semibold text-blue-900/80 num-tabular">
                  이행완료 {teacherSummary.completed} / {teacherSummary.target}명
                </p>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">미이행 인원</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      teacherSummary.incomplete === 0
                        ? 'text-[#334155]'
                        : 'text-rose-600'
                    }`}
                  >
                    {teacherSummary.incomplete}
                  </span>
                  <span className="text-sm font-bold text-slate-600">명</span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  대상 대비 {teacherSummary.incompletePct.toFixed(1)}%
                  {teacherSummary.pending > 0 && (
                    <span className="text-amber-700 font-semibold">
                      {' '}
                      · 기존 확인요청 {teacherSummary.pending}명
                    </span>
                  )}
                </p>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">미독촉 미이행자</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      unremindedBucket.nonCompliantCount === 0
                        ? 'text-[#334155]'
                        : 'text-indigo-700'
                    }`}
                  >
                    {unremindedBucket.nonCompliantCount}
                  </span>
                  <span className="text-sm font-bold text-slate-600">명</span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  {unremindedBucket.nonCompliantCount > 0
                    ? '1차 안내 발송 필요 대상'
                    : '미이행자 전원 안내 완료'}
                </p>
              </div>
            </div>
          </section>

          {/* 1-B. Status Distribution & Reminder Breakdown (2-column split) */}
          <div className="stats-two-col-grid grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Status Distribution Bars */}
            <section className="stats-print-card rounded-2xl border border-slate-200/90 bg-white shadow-xs p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      상태별 분포 ({month})
                    </h2>
                    <p className="text-[13px] font-medium text-slate-600 mt-0.5">
                      이행완료·미이행은 대상({teacherSummary.target}명) 대비, 제외는 전체({teacherSummary.total}명) 대비 비율입니다.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToTeacherTab('전체')}
                    className="print:hidden min-h-[36px] rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#2563EB] hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    명단 보기
                  </button>
                </div>

                {/* Combined Stacked Progress Bar */}
                <div className="mb-5">
                  <div className="h-3.5 w-full rounded-full bg-slate-200 overflow-hidden flex">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-300"
                      style={{
                        width: `${
                          teacherSummary.total > 0
                            ? (teacherSummary.completed / teacherSummary.total) * 100
                            : 0
                        }%`,
                      }}
                      title={`이행완료 ${teacherSummary.completed}명`}
                    />
                    {teacherSummary.pending > 0 && (
                      <div
                        className="h-full bg-amber-400 transition-all duration-300"
                        style={{
                          width: `${
                            teacherSummary.total > 0
                              ? (teacherSummary.pending / teacherSummary.total) * 100
                              : 0
                          }%`,
                        }}
                        title={`기존 확인요청 ${teacherSummary.pending}명`}
                      />
                    )}
                    <div
                      className="h-full bg-rose-500 transition-all duration-300"
                      style={{
                        width: `${
                          teacherSummary.total > 0
                            ? (teacherSummary.incomplete / teacherSummary.total) * 100
                            : 0
                        }%`,
                      }}
                      title={`미이행 ${teacherSummary.incomplete}명`}
                    />
                    <div
                      className="h-full bg-slate-400 transition-all duration-300"
                      style={{
                        width: `${
                          teacherSummary.total > 0
                            ? (teacherSummary.excluded / teacherSummary.total) * 100
                            : 0
                        }%`,
                      }}
                      title={`제외 ${teacherSummary.excluded}명`}
                    />
                  </div>
                </div>

                {/* Individual Bar Rows */}
                <div className="space-y-4">
                  {[
                    {
                      status: '이행완료' as const,
                      label: '이행완료',
                      count: teacherSummary.completed,
                      pct: teacherSummary.completedPct,
                      barClass: 'bg-[#2563EB]',
                      textClass:
                        teacherSummary.completed === 0
                          ? 'text-[#334155]'
                          : 'text-[#2563EB]',
                    },
                    ...(teacherSummary.pending > 0
                      ? [
                          {
                            status: '확인요청' as const,
                            label: '기존 확인요청',
                            count: teacherSummary.pending,
                            pct: teacherSummary.pendingPct,
                            barClass: 'bg-amber-500',
                            textClass: 'text-amber-700',
                          },
                        ]
                      : []),
                    {
                      status: '미이행' as const,
                      label: '미이행',
                      count: teacherSummary.incomplete,
                      pct: teacherSummary.incompletePct,
                      barClass: 'bg-rose-500',
                      textClass:
                        teacherSummary.incomplete === 0
                          ? 'text-[#334155]'
                          : 'text-rose-600',
                    },
                    {
                      status: '제외' as const,
                      label: '제외 (공용·휴가·출장 등)',
                      count: teacherSummary.excluded,
                      pct: teacherSummary.excludedPct,
                      barClass: 'bg-indigo-500',
                      textClass:
                        teacherSummary.excluded === 0
                          ? 'text-[#334155]'
                          : 'text-indigo-700',
                    },
                  ].map((item) => (
                    <button
                      key={item.status}
                      type="button"
                      onClick={() => onJumpToTeacherTab(item.status)}
                      className="w-full text-left group cursor-pointer rounded-xl p-2 -mx-2 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-baseline justify-between gap-2 mb-1.5">
                        <span className="text-sm font-bold text-slate-800 group-hover:text-[#2563EB] transition-colors">
                          {item.label}
                        </span>
                        <div className="flex items-baseline gap-2 num-tabular">
                          <span className={`text-lg font-extrabold ${item.textClass}`}>
                            {item.count}명
                          </span>
                          <span className="text-sm font-bold text-slate-600 w-14 text-right">
                            {item.pct.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${item.barClass}`}
                          style={{ width: `${Math.min(100, item.pct)}%` }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Reminder / Follow-up Stage Distribution */}
            <section className="stats-print-card rounded-2xl border border-slate-200/90 bg-white shadow-xs p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      독촉 · 안내 발송 현황
                    </h2>
                    <p className="text-[13px] font-medium text-slate-600 mt-0.5">
                      제외 인원을 뺀 점검 대상 기준 발송 단계별 인원과 현재 미이행자 분포입니다.
                    </p>
                  </div>
                  <BellRing className="w-5 h-5 text-[#2563EB] shrink-0" />
                </div>

                <div className="divide-y divide-slate-200/80 border-t border-b border-slate-200/80">
                  {remindBuckets.map((bucket) => {
                    const isUnremindedAlert =
                      bucket.key === 'unreminded' && bucket.nonCompliantCount > 0;
                    const maxNonCompliant = Math.max(1, teacherSummary.incomplete);
                    const barPct = Math.round(
                      (bucket.nonCompliantCount / maxNonCompliant) * 100
                    );

                    return (
                      <div key={bucket.key} className="py-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">
                              {bucket.label}
                            </div>
                            <div className="text-xs font-medium text-slate-500">
                              {bucket.description}
                            </div>
                          </div>

                          <div className="flex items-baseline gap-3 num-tabular text-right">
                            <div>
                              <span className="text-xs font-semibold text-slate-500 mr-1">
                                미이행
                              </span>
                              <span
                                className={`text-lg font-extrabold ${
                                  bucket.nonCompliantCount === 0
                                    ? 'text-[#334155]'
                                    : bucket.key === 'final' || bucket.key === 'second'
                                      ? 'text-rose-600'
                                      : isUnremindedAlert
                                        ? 'text-[#2563EB]'
                                        : 'text-amber-700'
                                }`}
                              >
                                {bucket.nonCompliantCount}명
                              </span>
                            </div>
                            <span className="text-slate-300">|</span>
                            <span className="text-xs font-bold text-slate-600">
                              누적 대상 {bucket.totalCount}명
                            </span>
                          </div>
                        </div>

                        {teacherSummary.incomplete > 0 && (
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                bucket.key === 'unreminded'
                                  ? 'bg-[#4F46E5]'
                                  : bucket.key === 'first'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                              style={{
                                width: `${bucket.nonCompliantCount > 0 ? Math.max(4, barPct) : 0}%`,
                              }}
                            />
                          </div>
                        )}

                        {bucket.nonCompliantNames.length > 0 && (
                          <div className="text-xs font-semibold text-slate-700 leading-relaxed">
                            <span className="text-slate-500 mr-1.5">대상자:</span>
                            {bucket.nonCompliantNames.slice(0, 12).join(', ')}
                            {bucket.nonCompliantNames.length > 12
                              ? ` 외 ${bucket.nonCompliantNames.length - 12}명`
                              : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {unremindedBucket.nonCompliantCount > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-sm">
                  <span className="font-bold text-blue-950 num-tabular">
                    아직 안내를 보내지 않은 미이행 교원이 {unremindedBucket.nonCompliantCount}명 있습니다.
                  </span>
                  <button
                    type="button"
                    onClick={() => onJumpToTeacherTab('미이행')}
                    className="print:hidden min-h-[36px] rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    미이행자 독촉하러 가기
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm font-bold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>미독촉 미이행 대상자가 없습니다.</span>
                </div>
              )}
            </section>
          </div>

          {/* 1-C. Exclusion Reason Breakdown */}
          <section className="stats-print-section rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 num-tabular">
                  제외 사유별 집계 ({teacherSummary.excluded}명)
                </h2>
                <p className="text-[13px] font-medium text-slate-600 mt-0.5">
                  제외 상태로 등록된 공용/시설PC, 연가·병가·출장·휴직 사유를 자동 분류합니다.
                </p>
              </div>
              {teacherSummary.excluded > 0 && (
                <button
                  type="button"
                  onClick={() => onJumpToTeacherTab('제외')}
                  className="print:hidden min-h-[36px] rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  제외 명단 확인
                </button>
              )}
            </div>

            {exclusionStats.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm font-medium text-slate-600">
                {month} 기준 제외 처리된 교원/공용 항목이 없습니다.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {exclusionStats.map((bucket) => (
                  <div
                    key={bucket.key}
                    className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 sm:px-6 py-4 odd:bg-white even:bg-slate-50/50"
                  >
                    <div className="md:w-56 shrink-0 flex items-center justify-between md:justify-start gap-3">
                      <span className="text-sm font-extrabold text-slate-900">
                        {bucket.label}
                      </span>
                      <span className="num-tabular text-sm font-extrabold text-indigo-700">
                        {bucket.count}명 ({bucket.pct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-500"
                          style={{ width: `${Math.min(100, bucket.pct)}%` }}
                        />
                      </div>
                      <p className="text-xs font-medium text-slate-600 leading-relaxed">
                        {bucket.names.join(', ')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 1-D. Monthly Completion Rate Trend Table */}
          <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <TrendingUp className="w-5 h-5 text-[#2563EB]" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 num-tabular">
                    월별 교사망 완료율 추이 비교 ({monthlyTrend.length}개월)
                  </h2>
                  <p className="text-[13px] font-medium text-slate-600 mt-0.5">
                    시트에서 불러온 월간 점검 이력을 비교합니다. 월을 클릭하면 해당 기준 월로 전환됩니다.
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-[#F1F5F9] border-b-2 border-slate-200 text-[13px] font-bold text-[#1E293B]">
                  <tr>
                    <th className="px-5 py-3.5">기준 월</th>
                    <th className="px-4 py-3.5 text-right">전체</th>
                    <th className="px-4 py-3.5 text-right">제외</th>
                    <th className="px-4 py-3.5 text-right">점검 대상</th>
                    <th className="px-4 py-3.5 text-right">이행완료</th>
                    <th className="px-4 py-3.5 text-right">미이행</th>
                    <th className="px-5 py-3.5 min-w-[200px]">완료율</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/75 text-sm">
                  {monthlyTrend.map((row) => {
                    const isCurrent = row.month === month;
                    return (
                      <tr
                        key={row.month}
                        onClick={() => onChangeMonth(row.month)}
                        className={`min-h-[54px] transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-blue-50/80 hover:bg-blue-100/70'
                            : 'odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/50'
                        }`}
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span className="num-tabular text-[15px] font-extrabold text-slate-900">
                            {row.month}
                          </span>
                          {isCurrent && (
                            <span className="ml-2 text-xs font-extrabold text-[#2563EB]">
                              현재 선택
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right num-tabular font-bold text-slate-700">
                          {row.total}명
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right num-tabular font-bold ${
                            row.excluded === 0 ? 'text-[#334155]' : 'text-indigo-700'
                          }`}
                        >
                          {row.excluded}명
                        </td>
                        <td className="px-4 py-3.5 text-right num-tabular font-extrabold text-slate-900">
                          {row.target}명
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right num-tabular font-extrabold ${
                            row.completed === 0 ? 'text-[#334155]' : 'text-emerald-600'
                          }`}
                        >
                          {row.completed}명
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right num-tabular font-extrabold ${
                            row.incomplete === 0 ? 'text-[#334155]' : 'text-rose-600'
                          }`}
                        >
                          {row.incomplete}명
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  row.completionRate >= 100
                                    ? 'bg-emerald-600'
                                    : 'bg-[#2563EB]'
                                }`}
                                style={{ width: `${Math.min(100, row.completionRate)}%` }}
                              />
                            </div>
                            <span
                              className={`num-tabular font-extrabold w-14 text-right ${
                                row.completionRate === 0
                                  ? 'text-[#334155]'
                                  : row.completionRate >= 100
                                    ? 'text-emerald-700'
                                    : 'text-[#2563EB]'
                              }`}
                            >
                              {row.completionRate.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {monthlyTrend.length <= 1 && (
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                현재 시트 응답에 1개 월({month}) 데이터만 포함되어 있습니다. 다른 월 데이터가 누적되면 월별 완료율 추이가 자동으로 나란히 비교됩니다.
              </div>
            )}
          </section>

          {/* 1-E. Habitual Non-Compliant Teachers Analytics */}
          <HabitualNonCompliantSection
            month={month}
            teachers={teachers}
            allTeachers={allTeachers}
            onChangeMonth={onChangeMonth}
            onJumpToTeacherTab={onJumpToTeacherTab}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: STUDENT NETWORK STATISTICS (Emerald / Teal Theme)              */}
      {/* ===================================================================== */}
      {subTab === 'student' && (
        <div className="space-y-6 print:space-y-4">
          {/* 2-A. Student Key Summary KPI Strip */}
          <section
            aria-label="학생망 핵심 통계 요약"
            className="stats-print-card rounded-2xl border border-emerald-200/80 bg-white shadow-xs overflow-hidden"
          >
            <div className="stats-kpi-grid grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">
                  전체 학생망 PC ({quarter})
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      studentSummary.totalPcs === 0 ? 'text-[#334155]' : 'text-slate-900'
                    }`}
                  >
                    {studentSummary.totalPcs}
                  </span>
                  <span className="text-sm font-bold text-slate-600">대</span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  전체 {studentSummary.totalZones}개 구역 · 실무사 {staffStats.length}명
                </p>
              </div>

              <div className="p-5 sm:p-6 bg-emerald-50/45">
                <div className="text-sm font-bold text-emerald-950">PC 점검 완료율</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      studentSummary.completionRate === 0
                        ? 'text-[#334155]'
                        : 'text-[#059669]'
                    }`}
                  >
                    {studentSummary.completionRate.toFixed(1)}
                  </span>
                  <span className="text-sm font-bold text-emerald-900">%</span>
                </div>
                <p className="mt-2 text-[13px] font-semibold text-emerald-900/80 num-tabular">
                  완료 {studentSummary.checkedPcs}대 / 잔여 {studentSummary.remainingPcs}대
                </p>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">완료 구역 현황</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      studentSummary.completedZones === 0
                        ? 'text-[#334155]'
                        : 'text-[#0D9488]'
                    }`}
                  >
                    {studentSummary.completedZones}
                  </span>
                  <span className="num-tabular text-lg font-bold text-slate-500">
                    / {studentSummary.totalZones}곳
                  </span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  진행중 {studentSummary.inProgressZones}곳 · 미점검 {studentSummary.uncheckedZones}곳
                </p>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">미완료 잔여 PC</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      studentSummary.remainingPcs === 0
                        ? 'text-[#334155]'
                        : 'text-rose-600'
                    }`}
                  >
                    {studentSummary.remainingPcs}
                  </span>
                  <span className="text-sm font-bold text-slate-600">대</span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  미완료 구역 {studentSummary.incompleteZonesCount}곳
                </p>
              </div>
            </div>
          </section>

          {/* 2-B. Per-Staff Aggregation Table */}
          <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#059669]" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 num-tabular">
                    담당 실무사별 집계표 ({staffStats.length}명)
                  </h2>
                  <p className="text-[13px] font-medium text-slate-600 mt-0.5">
                    실무사별 담당 구역 수, 전체 PC, 점검 완료, 잔여(미점검/진행중) 대수 및 완료율을 한눈에 비교합니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onJumpToStudentTab}
                className="print:hidden min-h-[38px] rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-[#059669] hover:bg-emerald-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                학생망 점검 화면 이동
              </button>
            </div>

            {staffStats.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm font-medium text-slate-600">
                {quarter} 분기 학생망 구역 데이터가 없습니다.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-[#F1F5F9] border-b-2 border-slate-200 text-[13px] font-bold text-[#1E293B]">
                    <tr>
                      <th className="px-5 py-3.5">담당 실무사</th>
                      <th className="px-4 py-3.5 text-right">담당 구역</th>
                      <th className="px-4 py-3.5 text-right">전체 PC</th>
                      <th className="px-4 py-3.5 text-right">점검 완료</th>
                      <th className="px-4 py-3.5 text-right">미점검 · 잔여</th>
                      <th className="px-5 py-3.5 min-w-[210px]">완료율 (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/75 text-sm">
                    {staffStats.map((st) => {
                      const isDone = st.remainingPcs === 0 && st.totalPcs > 0;
                      return (
                        <tr
                          key={st.staffName}
                          className="min-h-[54px] odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/45 transition-colors"
                        >
                          <td className="px-5 py-3.5 font-extrabold text-[15px] text-slate-900 whitespace-nowrap">
                            {st.staffName}
                          </td>
                          <td className="px-4 py-3.5 text-right num-tabular font-bold text-slate-700 whitespace-nowrap">
                            {st.completedZoneCount} / {st.zoneCount}구역
                          </td>
                          <td className="px-4 py-3.5 text-right num-tabular font-extrabold text-slate-900 whitespace-nowrap">
                            {st.totalPcs}대
                          </td>
                          <td
                            className={`px-4 py-3.5 text-right num-tabular font-extrabold whitespace-nowrap ${
                              st.checkedPcs === 0 ? 'text-[#334155]' : 'text-[#059669]'
                            }`}
                          >
                            {st.checkedPcs}대
                          </td>
                          <td
                            className={`px-4 py-3.5 text-right num-tabular font-extrabold whitespace-nowrap ${
                              st.remainingPcs === 0 ? 'text-[#334155]' : 'text-rose-600'
                            }`}
                          >
                            {st.remainingPcs}대
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    isDone ? 'bg-[#059669]' : 'bg-[#0D9488]'
                                  }`}
                                  style={{ width: `${Math.min(100, st.completionRate)}%` }}
                                />
                              </div>
                              <span
                                className={`num-tabular font-extrabold w-14 text-right ${
                                  st.completionRate === 0
                                    ? 'text-[#334155]'
                                    : isDone
                                      ? 'text-[#059669]'
                                      : 'text-[#0D9488]'
                                }`}
                              >
                                {st.completionRate.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-emerald-50/70 border-t-2 border-emerald-200 text-sm font-extrabold">
                    <tr>
                      <td className="px-5 py-3.5 text-emerald-950">전체 합계</td>
                      <td className="px-4 py-3.5 text-right num-tabular text-emerald-950">
                        {studentSummary.completedZones} / {studentSummary.totalZones}구역
                      </td>
                      <td className="px-4 py-3.5 text-right num-tabular text-slate-900">
                        {studentSummary.totalPcs}대
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right num-tabular ${
                          studentSummary.checkedPcs === 0
                            ? 'text-[#334155]'
                            : 'text-[#059669]'
                        }`}
                      >
                        {studentSummary.checkedPcs}대
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right num-tabular ${
                          studentSummary.remainingPcs === 0
                            ? 'text-[#334155]'
                            : 'text-rose-600'
                        }`}
                      >
                        {studentSummary.remainingPcs}대
                      </td>
                      <td className="px-5 py-3.5 text-right num-tabular text-[#059669]">
                        {studentSummary.completionRate.toFixed(1)}%
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* 2-C. Zone Progress & Incomplete Zones List */}
          <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 num-tabular">
                  구역별 진행 현황 · 미완료 구역 ({incompleteZones.length}곳)
                </h2>
                <p className="text-[13px] font-medium text-slate-600 mt-0.5 num-tabular">
                  완료 {studentSummary.completedZones}곳 / 전체 {studentSummary.totalZones}곳 (구역 완료율 {studentSummary.zoneCompletionRate.toFixed(1)}%)
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs font-extrabold num-tabular">
                <span className="text-[#059669]">완료 {studentSummary.completedZones}</span>
                <span className="text-slate-300">·</span>
                <span
                  className={
                    studentSummary.inProgressZones === 0 ? 'text-[#334155]' : 'text-[#0D9488]'
                  }
                >
                  진행중 {studentSummary.inProgressZones}
                </span>
                <span className="text-slate-300">·</span>
                <span
                  className={
                    studentSummary.uncheckedZones === 0 ? 'text-[#334155]' : 'text-rose-600'
                  }
                >
                  미점검 {studentSummary.uncheckedZones}
                </span>
              </div>
            </div>

            {incompleteZones.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-[#059669] mx-auto" />
                <p className="text-base font-extrabold text-slate-900">
                  {studentSummary.totalZones > 0
                    ? `${quarter} 분기 모든 구역(${studentSummary.totalZones}곳) 점검이 완료되었습니다.`
                    : '등록된 구역이 없습니다.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-[#F1F5F9] border-b-2 border-slate-200 text-[13px] font-bold text-[#1E293B]">
                    <tr>
                      <th className="px-5 py-3.5">구역명 · 위치</th>
                      <th className="px-4 py-3.5">담당 실무사</th>
                      <th className="px-4 py-3.5">상태</th>
                      <th className="px-4 py-3.5 text-right">완료 / 전체</th>
                      <th className="px-4 py-3.5 text-right">잔여 대수</th>
                      <th className="px-5 py-3.5">현장 메모</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/75 text-sm">
                    {incompleteZones.map((zone, idx) => {
                      const remaining = Math.max(0, zone.totalCount - zone.checkedCount);
                      const statusLabel = zone.checkedCount > 0 ? '진행중' : '미점검';
                      return (
                        <tr
                          key={`${zone.id}-${idx}`}
                          className="min-h-[54px] odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/45 transition-colors"
                        >
                          <td className="px-5 py-3.5">
                            <div className="font-extrabold text-slate-900">{zone.name}</div>
                            {zone.building && (
                              <div className="text-xs font-medium text-slate-500 mt-0.5">
                                {zone.building}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-bold text-slate-800 whitespace-nowrap">
                            {zone.assignee || '미배정'}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-full border-2 px-2.5 py-0.5 text-xs font-extrabold ${
                                statusLabel === '진행중'
                                  ? 'border-teal-300 bg-teal-50 text-teal-800'
                                  : 'border-rose-300 bg-rose-50 text-rose-700'
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right num-tabular font-bold text-slate-800 whitespace-nowrap">
                            {zone.checkedCount} / {zone.totalCount}대
                          </td>
                          <td className="px-4 py-3.5 text-right num-tabular font-extrabold text-rose-600 whitespace-nowrap">
                            -{remaining}대
                          </td>
                          <td className="px-5 py-3.5 text-slate-700">
                            {zone.memo ? (
                              <span>{zone.memo}</span>
                            ) : (
                              <span className="text-slate-400">메모 없음</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 2-D. Quarterly Trend Comparison Table */}
          <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <BarChart3 className="w-5 h-5 text-[#059669]" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 num-tabular">
                    분기별 학생망 완료율 추이 비교 ({quarterlyTrend.length}개 분기)
                  </h2>
                  <p className="text-[13px] font-medium text-slate-600 mt-0.5">
                    시트에 기록된 분기별 학생망 점검 현황을 비교합니다. 분기를 클릭하면 해당 기준 분기로 전환됩니다.
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-[#F1F5F9] border-b-2 border-slate-200 text-[13px] font-bold text-[#1E293B]">
                  <tr>
                    <th className="px-5 py-3.5">기준 분기</th>
                    <th className="px-4 py-3.5 text-right">완료 / 전체 구역</th>
                    <th className="px-4 py-3.5 text-right">전체 PC</th>
                    <th className="px-4 py-3.5 text-right">점검 완료</th>
                    <th className="px-4 py-3.5 text-right">잔여 PC</th>
                    <th className="px-5 py-3.5 min-w-[200px]">완료율</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/75 text-sm">
                  {quarterlyTrend.map((row) => {
                    const isCurrent = row.quarter === quarter;
                    return (
                      <tr
                        key={row.quarter}
                        onClick={() => onChangeQuarter(row.quarter)}
                        className={`min-h-[54px] transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-emerald-50/80 hover:bg-emerald-100/70'
                            : 'odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/45'
                        }`}
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span className="num-tabular text-[15px] font-extrabold text-slate-900">
                            {row.quarter}
                          </span>
                          {isCurrent && (
                            <span className="ml-2 text-xs font-extrabold text-[#059669]">
                              현재 선택
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right num-tabular font-bold text-slate-700">
                          {row.completedZoneCount} / {row.zoneCount}구역
                        </td>
                        <td className="px-4 py-3.5 text-right num-tabular font-extrabold text-slate-900">
                          {row.totalPcs}대
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right num-tabular font-extrabold ${
                            row.checkedPcs === 0 ? 'text-[#334155]' : 'text-[#059669]'
                          }`}
                        >
                          {row.checkedPcs}대
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right num-tabular font-extrabold ${
                            row.remainingPcs === 0 ? 'text-[#334155]' : 'text-rose-600'
                          }`}
                        >
                          {row.remainingPcs}대
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#059669] to-[#0D9488]"
                                style={{ width: `${Math.min(100, row.completionRate)}%` }}
                              />
                            </div>
                            <span
                              className={`num-tabular font-extrabold w-14 text-right ${
                                row.completionRate === 0
                                  ? 'text-[#334155]'
                                  : 'text-[#059669]'
                              }`}
                            >
                              {row.completionRate.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {quarterlyTrend.length <= 1 && (
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>
                  현재 시트 응답에 1개 분기({quarter}) 데이터만 포함되어 있습니다. 분기 데이터가 누적되면 추이가 자동으로 비교됩니다.
                </span>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Print-Only Footer */}
      <footer className="stats-print-footer hidden print:flex items-center justify-between pt-3 border-t border-slate-300 text-[11px] font-semibold text-slate-500 num-tabular">
        <span>상일미디어고등학교 · 보안ON 정보보안 점검 관리시스템</span>
        <span>출력일시: {printedAt}</span>
      </footer>
    </div>
  );
};
