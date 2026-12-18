import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  FileSpreadsheet,
  FileText,
  Filter,
  Printer,
  X,
} from 'lucide-react';
import type {
  PrivacyTrackingRecord,
  StudentIpCheckRecord,
  StudentZoneRecord,
  StudentZoneStatus,
  TeacherCheckStatus,
  TeacherMasterRecord,
  TeacherRecord,
} from '../types/boan';
import {
  extractAllPrivacyTrackingByMonthFromResponse,
  gasGet,
} from '../utils/api.js';
import { buildPrivacyStatsBundle } from '../utils/privacyStatsHelper';
import { mergePrivacyTrackingMaps } from '../utils/privacyTrackingStore';
import {
  buildOfficialReportData,
  CANONICAL_STAFF_LIST,
  compareStaffName,
  downloadOfficialReportXlsx,
  SCHOOL_NAME,
} from '../utils/reportExportHelper';
import {
  formatKoreanMonthLabel,
  formatKoreanQuarterLabel,
  PRIVACY_SSAMPC_RESET_GUIDE_LINE,
  summarizeStudentZones,
  type ExecutiveReportScope,
} from '../utils/statsHelper';

interface OfficialReportModalProps {
  open: boolean;
  initialScope?: ExecutiveReportScope;
  onChangeScope?: (scope: ExecutiveReportScope) => void;
  month: string;
  quarter: string;
  teachers: TeacherRecord[];
  allTeachers?: TeacherRecord[];
  masterTeachers?: TeacherMasterRecord[];
  zones: StudentZoneRecord[];
  studentIpChecks: StudentIpCheckRecord[];
  privacyTrackingByMonth?: Record<string, Record<string, PrivacyTrackingRecord>>;
  onClose: () => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

function getPrivacyActionBadgeClass(status: '조치 완료' | '안내 완료' | '미안내'): string {
  switch (status) {
    case '조치 완료':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case '안내 완료':
      return 'bg-blue-50 text-[#2563EB] border-blue-200';
    default:
      return 'bg-amber-50 text-amber-800 border-amber-300';
  }
}

function getTeacherStatusBadgeClass(status: TeacherCheckStatus): string {
  switch (status) {
    case '이행완료':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case '점수미달':
      return 'bg-violet-50 text-violet-700 border-violet-300';
    case '미이행':
      return 'bg-rose-50 text-rose-700 border-rose-300';
    case '확인요청':
      return 'bg-amber-50 text-amber-800 border-amber-300';
    case '제외':
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function getZoneStatusBadgeClass(status: StudentZoneStatus): string {
  switch (status) {
    case '완료':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case '진행중':
      return 'bg-amber-50 text-amber-800 border-amber-300';
    case '미점검':
      return 'bg-rose-50 text-rose-700 border-rose-300';
    case '제외':
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export const OfficialReportModal: React.FC<OfficialReportModalProps> = ({
  open,
  initialScope = 'combined_privacy',
  onChangeScope,
  month,
  quarter,
  teachers,
  allTeachers = [],
  masterTeachers = [],
  zones,
  studentIpChecks,
  privacyTrackingByMonth = {},
  onClose,
  onNotify,
}) => {
  const [activeScope, setActiveScope] = useState<ExecutiveReportScope>(initialScope);
  const [selectedStaff, setSelectedStaff] = useState<string>('전체');
  const [isExportingXlsx, setIsExportingXlsx] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [fetchedPrivacyByMonth, setFetchedPrivacyByMonth] = useState<
    Record<string, Record<string, PrivacyTrackingRecord>>
  >({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const handleSelectScope = (nextScope: ExecutiveReportScope) => {
    setActiveScope(nextScope);
    onChangeScope?.(nextScope);
  };

  // Sync default report scope & body print class when modal opens/closes
  useEffect(() => {
    if (open) {
      setActiveScope(initialScope);
      setSelectedStaff('전체');
      setShowScrollTop(false);
      document.body.classList.add('printing-official-report');
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      return () => {
        document.body.classList.remove('printing-official-report');
      };
    }
    document.body.classList.remove('printing-official-report');
    return undefined;
  }, [open, initialScope]);

  // Silently hydrate latest Monthly_Privacy rows when modal opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await gasGet('getMonthlyPrivacy', { month, includeAll: 'true' });
        if (cancelled || !res || res.status === 'error' || res.ok === false) return;
        const allByMonth = extractAllPrivacyTrackingByMonthFromResponse(res) as Record<
          string,
          Record<string, PrivacyTrackingRecord>
        >;
        if (!cancelled && Object.keys(allByMonth).length > 0) {
          setFetchedPrivacyByMonth(allByMonth);
        }
      } catch {
        // Gracefully fall back to parent privacyTrackingByMonth + localStorage
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, month]);

  // Reset scroll position when switching scope or staff filter
  useEffect(() => {
    if (!open) return;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    setShowScrollTop(false);
  }, [open, activeScope, selectedStaff]);

  const combinedPrivacyByMonth = useMemo(() => {
    const merged: Record<string, Record<string, PrivacyTrackingRecord>> = {
      ...privacyTrackingByMonth,
    };
    Object.entries(fetchedPrivacyByMonth).forEach(([mKey, map]) => {
      merged[mKey] = mergePrivacyTrackingMaps(merged[mKey] || {}, map);
    });
    return merged;
  }, [privacyTrackingByMonth, fetchedPrivacyByMonth]);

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

  const report = useMemo(
    () =>
      buildOfficialReportData(
        month,
        quarter,
        teachers,
        zones,
        studentIpChecks,
        privacyBundle
      ),
    [month, quarter, teachers, zones, studentIpChecks, privacyBundle]
  );

  // Staff filter dropdown options: canonical 6 staff (가나다순) + any extra assignees present in DB
  const staffOptions = useMemo(() => {
    const set = new Set<string>(CANONICAL_STAFF_LIST);
    report.normalizedZones.forEach((z) => {
      if (z.assignee && z.assignee !== '미배정') set.add(z.assignee);
    });
    const sorted = Array.from(set).sort(compareStaffName);
    if (report.normalizedZones.some((z) => z.assignee === '미배정')) {
      sorted.push('미배정');
    }
    return sorted;
  }, [report.normalizedZones]);

  const filteredZones = useMemo(() => {
    if (selectedStaff === '전체') return report.normalizedZones;
    return report.normalizedZones.filter((z) => z.assignee === selectedStaff);
  }, [report.normalizedZones, selectedStaff]);

  const filteredIncompletePcs = useMemo(() => {
    if (selectedStaff === '전체') return report.incompleteStudentPcs;
    return report.incompleteStudentPcs.filter((pc) => pc.assignee === selectedStaff);
  }, [report.incompleteStudentPcs, selectedStaff]);

  const filteredStudentSummary = useMemo(
    () => summarizeStudentZones(filteredZones),
    [filteredZones]
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const monthLabel = formatKoreanMonthLabel(month);
  const quarterLabel = formatKoreanQuarterLabel(quarter);

  const includeTeacher =
    activeScope === 'combined_privacy' ||
    activeScope === 'teacher_privacy' ||
    activeScope === 'combined' ||
    activeScope === 'teacher';
  const includePrivacy =
    activeScope === 'combined_privacy' ||
    activeScope === 'teacher_privacy' ||
    activeScope === 'privacy';
  const includeStudent =
    activeScope === 'combined_privacy' ||
    activeScope === 'combined' ||
    activeScope === 'student';

  const sectionCount =
    (includeTeacher ? 1 : 0) + (includePrivacy ? 1 : 0) + (includeStudent ? 1 : 0);
  const isMultiSection = sectionCount > 1;
  const romanNumerals = ['Ⅰ', 'Ⅱ', 'Ⅲ'];
  let romanCursor = 0;
  const teacherRoman = includeTeacher ? romanNumerals[romanCursor++] : '';
  const privacyRoman = includePrivacy ? romanNumerals[romanCursor++] : '';
  const studentRoman = includeStudent ? romanNumerals[romanCursor++] : '';

  const reportDocumentTitle =
    activeScope === 'combined_privacy'
      ? `정기 보안점검 · 개인정보보안 통합 보고서 (${monthLabel} / ${quarterLabel})`
      : activeScope === 'teacher_privacy'
        ? `월간 교사망 · 개인정보보안 점검 보고서 (${monthLabel})`
        : activeScope === 'privacy'
          ? `월말 개인정보 미처리 점검 보고서 (${monthLabel})`
          : activeScope === 'combined'
            ? `정기 보안점검 통합 보고서 (${monthLabel} / ${quarterLabel})`
            : activeScope === 'teacher'
              ? `월간 교사망 보안점검 보고서 (${monthLabel})`
              : `분기별 학생망 보안점검 보고서 (${quarterLabel})`;

  const handleDownloadXlsx = async () => {
    if (isExportingXlsx) return;
    setIsExportingXlsx(true);
    try {
      const filename = await downloadOfficialReportXlsx(report, teachers);
      onNotify(
        `엑셀 파일(${filename})을 다운로드했습니다. (4개 시트: 학생망 요약·미완료 취약PC·교사망 현황·개인정보 미처리)`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : '엑셀 파일 생성 중 오류가 발생했습니다.',
        'error'
      );
    } finally {
      setIsExportingXlsx(false);
    }
  };

  const handlePrintReport = () => {
    const prevTitle = document.title;
    const printTitle =
      activeScope === 'combined_privacy'
        ? `보안ON_통합_보안점검_개인정보_보고서_${month}_${quarter}`
        : activeScope === 'teacher_privacy'
          ? `보안ON_교사망_개인정보_점검보고서_${month}`
          : activeScope === 'privacy'
            ? `보안ON_월말_개인정보_미처리_점검보고서_${month}`
            : activeScope === 'combined'
              ? `보안ON_교사망_학생망_통합보고서_${month}_${quarter}`
              : activeScope === 'teacher'
                ? `보안ON_월간_교사망_보안점검_보고서_${month}`
                : `보안ON_분기별_학생망_보안점검_보고서_${quarter}`;
    document.title = printTitle;
    document.body.classList.add('printing-official-report');

    let restored = false;
    const restoreTitle = () => {
      if (restored) return;
      restored = true;
      document.title = prevTitle;
    };

    window.addEventListener('afterprint', restoreTitle, { once: true });
    try {
      window.print();
    } catch {
      restoreTitle();
      onNotify(
        '현재 환경에서는 인쇄 창을 열 수 없습니다. 브라우저의 인쇄(Ctrl+P) 기능을 이용해 주세요.',
        'error'
      );
      return;
    }
    setTimeout(restoreTitle, 1500);
  };

  const handleReportScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextVisible = e.currentTarget.scrollTop >= 200;
    setShowScrollTop((prev) => (prev === nextVisible ? prev : nextVisible));
  };

  const handleScrollToTop = () => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className="official-report-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5 backdrop-blur-[1px] print:static print:inset-auto print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="official-report-title"
    >
      <div className="relative w-[94vw] max-w-[1280px] max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden print:block print:w-full print:max-h-none print:max-w-none print:rounded-none print:border-0 print:shadow-none print:overflow-visible">
        {/* Top Modal Header (Hidden on Print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/90 print:hidden">
          <div className="min-w-0">
            <h2
              id="official-report-title"
              className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2"
            >
              <FileText className="w-5 h-5 text-[#059669] shrink-0" />
              점검 보고서 출력
            </h2>
            <p className="mt-0.5 text-xs sm:text-[13px] font-medium text-slate-600 num-tabular">
              월간 교사망·개인정보 {month} · 분기별 학생망 {quarter}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadXlsx}
              disabled={isExportingXlsx}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-[#059669] px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#047857] disabled:opacity-60 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              title="학생망 구역요약 · 미완료/취약 PC 상세 · 교사망 월간현황 · 개인정보 미처리 4개 시트 엑셀 다운로드"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              {isExportingXlsx ? '엑셀 생성 중...' : '엑셀 다운로드 (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={handlePrintReport}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#1D4ED8] shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              title="인쇄 창에서 'PDF로 저장'을 선택하면 선명한 A4 PDF로 저장됩니다."
            >
              <Printer className="w-4 h-4 shrink-0" />
              PDF / 인쇄
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Report Scope Selector + Student Staff Filter (Hidden on Print) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-2.5 border-b border-slate-200 bg-white print:hidden">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 focus-within:border-[#2563EB] focus-within:bg-white transition-colors">
              <span className="whitespace-nowrap text-slate-600">보고 범위</span>
              <select
                value={activeScope}
                onChange={(e) => handleSelectScope(e.target.value as ExecutiveReportScope)}
                aria-label="보고서 출력 범위 선택"
                className="bg-transparent text-xs sm:text-[13px] font-extrabold text-slate-900 focus:outline-none cursor-pointer pr-1 num-tabular"
              >
                <option value="combined_privacy">통합 보고 (교사망+개인정보+학생망)</option>
                <option value="teacher_privacy">교사망 + 개인정보 ({month})</option>
                <option value="privacy">개인정보보안 단독 ({month})</option>
                <option value="combined">통합 보고 (교사망+학생망)</option>
                <option value="teacher">교사망 단독 ({month})</option>
                <option value="student">학생망 단독 ({quarter})</option>
              </select>
            </label>

            {includeStudent && (
              <label className="inline-flex items-center gap-1.5 h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 focus-within:border-[#059669] focus-within:bg-white transition-colors">
                <Filter className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                <span className="whitespace-nowrap">담당 실무사</span>
                <select
                  value={selectedStaff}
                  onChange={(e) => setSelectedStaff(e.target.value)}
                  aria-label="담당 실무사 필터"
                  className="bg-transparent text-xs sm:text-[13px] font-extrabold text-slate-900 focus:outline-none cursor-pointer pr-1"
                >
                  <option value="전체">전체 ({report.normalizedZones.length}개 구역)</option>
                  {staffOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <span className="text-[11px] sm:text-xs font-medium text-slate-500">
            인쇄 창에서 &apos;PDF로 저장&apos;을 선택하면 선명한 A4 PDF로 저장됩니다.
          </span>
        </div>

        {/* Printable Official Document Area */}
        <div
          ref={scrollContainerRef}
          onScroll={handleReportScroll}
          className="flex-1 overflow-y-auto bg-slate-100/70 p-3 sm:p-5 print:overflow-visible print:bg-white print:p-0"
        >
          <article
            id="official-report-printable"
            className="mx-auto w-full max-w-[1160px] rounded-xl border border-slate-300 bg-white p-5 sm:p-7 shadow-sm space-y-6 text-slate-900 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
          >
            {/* Clean Full-Width A4 Document Header */}
            <header className="w-full pb-4 border-b-2 border-slate-900 space-y-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                {reportDocumentTitle}
              </h1>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs sm:text-[13px] font-semibold text-slate-700 num-tabular">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {(includeTeacher || includePrivacy) && (
                    <span>
                      기준 월: {monthLabel} ({month})
                    </span>
                  )}
                  {(includeTeacher || includePrivacy) && includeStudent && <span>·</span>}
                  {includeStudent && (
                    <span>
                      기준 분기: {quarterLabel} ({quarter})
                    </span>
                  )}
                  {includeStudent && selectedStaff !== '전체' && (
                    <>
                      <span>·</span>
                      <span className="font-extrabold text-[#059669]">
                        담당 실무사: {selectedStaff}
                      </span>
                    </>
                  )}
                </div>
                <span className="text-slate-600">출력일시: {report.generatedAt}</span>
              </div>
            </header>

            {/* ==================== SECTION A: MONTHLY TEACHER NETWORK ==================== */}
            {includeTeacher && (
              <section className="space-y-5">
                {isMultiSection && (
                  <div className="border-b-2 border-[#2563EB] pb-1.5">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                      {teacherRoman}. 월간 교사망 보안점검 현황 ({monthLabel})
                    </h2>
                  </div>
                )}

                {/* Summary KPI Box */}
                <div className="print-avoid-break rounded-xl border border-slate-300 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                      1. 월간 교사망 전체 이행률 요약 ({monthLabel})
                    </h2>
                    <span className="num-tabular text-base sm:text-lg font-extrabold text-[#2563EB]">
                      이행률 {report.teacherSummary.completedPct.toFixed(1)}%
                    </span>
                  </div>

                  <table className="w-full border-collapse border border-slate-300 bg-white text-center text-xs sm:text-sm num-tabular">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800 font-bold">
                        <th className="border border-slate-300 px-2 py-2">전체 인원</th>
                        <th className="border border-slate-300 px-2 py-2">점검 대상</th>
                        <th className="border border-slate-300 px-2 py-2 text-emerald-800 bg-emerald-50/60">
                          이행완료 (100점)
                        </th>
                        <th className="border border-slate-300 px-2 py-2 text-violet-800 bg-violet-50/60">
                          점수미달
                        </th>
                        <th className="border border-slate-300 px-2 py-2 text-rose-800 bg-rose-50/60">
                          미이행
                        </th>
                        <th className="border border-slate-300 px-2 py-2 text-slate-700">제외</th>
                        <th className="border border-slate-300 px-2 py-2 bg-blue-50 text-[#1D4ED8]">
                          이행률 (%)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-extrabold text-slate-900">
                        <td className="border border-slate-300 px-2 py-2.5">
                          {report.teacherSummary.total}명
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5">
                          {report.teacherSummary.target}명
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-emerald-700">
                          {report.teacherSummary.completed}명
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-violet-700">
                          {report.teacherSummary.underScore}명
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-rose-700">
                          {report.teacherSummary.uninspected}명
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-slate-600">
                          {report.teacherSummary.excluded}명
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 bg-blue-50/70 text-[#2563EB]">
                          {report.teacherSummary.completedPct.toFixed(1)}%
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 1-1. 점수미달 / 미이행 명단 */}
                <div className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 border-b border-slate-300 pb-1">
                    2. 점수미달 · 미이행 대상자 명단 ({report.incompleteTeachers.length}명)
                  </h3>
                  {report.incompleteTeachers.length > 0 ? (
                    <table className="w-full border-collapse border border-slate-300 text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-800 font-bold">
                          <th className="border border-slate-300 px-2 py-1.5 w-9 text-center">No</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left w-28">부서/교무실</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left w-20">성명</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left w-28">PC정보(IP)</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-center w-20">점검 상태</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left">비고 / 취약 메모</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.incompleteTeachers.map((t, idx) => (
                          <tr key={`${t.id}-${idx}`}>
                            <td className="border border-slate-300 px-2 py-1.5 text-center num-tabular">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5">
                              {t.department || '—'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 font-bold">
                              {t.name}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 num-tabular">
                              {t.ipAddress || t.pcInfo || '—'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center">
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-bold ${getTeacherStatusBadgeClass(
                                  t.status
                                )}`}
                              >
                                {t.status}
                              </span>
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                              {t.memo || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-xs font-bold text-emerald-700 pl-1">
                      점검 대상 교원 전원 100점 이행완료 되었습니다.
                    </p>
                  )}
                </div>

                {/* 1-2. 제외 인원 명단 */}
                <div className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 border-b border-slate-300 pb-1">
                    3. 점검 제외 인원 사유별 명단 ({report.excludedTeachers.length}명)
                  </h3>
                  {report.exclusionStats.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-xs num-tabular">
                      {report.exclusionStats.map((item) => (
                        <span
                          key={item.key}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-bold text-slate-700"
                        >
                          {item.label}: {item.count}명
                        </span>
                      ))}
                    </div>
                  )}
                  {report.excludedTeachers.length > 0 ? (
                    <table className="w-full border-collapse border border-slate-300 text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-800 font-bold">
                          <th className="border border-slate-300 px-2 py-1.5 w-9 text-center">No</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left w-28">부서/교무실</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left w-20">성명</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left w-28">PC정보(IP)</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left">제외 사유 / 메모</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.excludedTeachers.map((t, idx) => (
                          <tr key={`${t.id}-${idx}`}>
                            <td className="border border-slate-300 px-2 py-1.5 text-center num-tabular">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5">
                              {t.department || '—'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 font-bold">
                              {t.name}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 num-tabular">
                              {t.ipAddress || t.pcInfo || '—'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                              {t.memo || '사유 미기재'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-xs text-slate-500 pl-1">해당 월 점검 제외 인원이 없습니다.</p>
                  )}
                </div>

                {/* 1-3. 전체 월간 교사망 현황 */}
                <div className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 border-b border-slate-300 pb-1">
                    4. 교사망 월간 점검 전체 현황 ({report.sortedTeachers.length}명)
                  </h3>
                  <table className="w-full border-collapse border border-slate-300 text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800 font-bold">
                        <th className="border border-slate-300 px-2 py-1.5 w-9 text-center">No</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-28">부서/교무실</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-20">성명</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-28">PC정보(IP)</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-center w-20">점검 상태</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-center w-28">확인 일시</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">비고/취약메모</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.sortedTeachers.map((t, idx) => (
                        <tr key={`${t.id}-${idx}`}>
                          <td className="border border-slate-300 px-2 py-1.5 text-center num-tabular">
                            {idx + 1}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5">
                            {t.department || '—'}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 font-bold">
                            {t.name}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 num-tabular">
                            {t.ipAddress || t.pcInfo || '—'}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 text-center">
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-bold ${getTeacherStatusBadgeClass(
                                t.status
                              )}`}
                            >
                              {t.status}
                            </span>
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 text-center num-tabular text-slate-600 whitespace-nowrap">
                            {t.updatedAt || '—'}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 text-slate-700">
                            {t.memo || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* ==================== SECTION B: MONTHLY PRIVACY UNPROCESSED ==================== */}
            {includePrivacy && (
              <section
                className={`space-y-5 ${
                  includeTeacher
                    ? 'border-t-2 border-slate-200 pt-6 print:border-t-0 print:pt-0 print-section-break'
                    : ''
                }`}
              >
                {isMultiSection && (
                  <div className="border-b-2 border-[#2563EB] pb-1.5">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                      {privacyRoman}. 월말 개인정보 미처리 점검 현황 ({monthLabel})
                    </h2>
                  </div>
                )}

                {/* Privacy Summary KPI Box */}
                <div className="print-avoid-break rounded-xl border border-slate-300 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                      1. 개인정보 미처리 점검 요약 ({monthLabel})
                    </h2>
                    <span className="num-tabular text-base sm:text-lg font-extrabold text-[#2563EB]">
                      총 미처리 {report.privacySummary.totalFiles.toLocaleString()}건
                      {report.privacySummary.filesDelta !== null && (
                        <span
                          className={`ml-2 text-xs sm:text-sm font-extrabold ${
                            report.privacySummary.filesDelta > 0
                              ? 'text-rose-600'
                              : report.privacySummary.filesDelta < 0
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                          }`}
                        >
                          (
                          {report.privacySummary.filesDelta > 0
                            ? `▲ ${report.privacySummary.filesDelta.toLocaleString()}건`
                            : report.privacySummary.filesDelta < 0
                              ? `▼ ${Math.abs(report.privacySummary.filesDelta).toLocaleString()}건`
                              : '전월 동일'}
                          )
                        </span>
                      )}
                    </span>
                  </div>

                  <table className="w-full border-collapse border border-slate-300 bg-white text-center text-xs sm:text-sm num-tabular">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800 font-bold">
                        <th className="border border-slate-300 px-2 py-2 bg-rose-50/60 text-rose-900">
                          총 미처리 파일 건수
                        </th>
                        <th className="border border-slate-300 px-2 py-2">
                          미처리 교원 수
                        </th>
                        <th className="border border-slate-300 px-2 py-2 bg-blue-50/60 text-[#1D4ED8]">
                          안내 발송 완료
                        </th>
                        <th className="border border-slate-300 px-2 py-2 bg-emerald-50/60 text-emerald-800">
                          조치 완료
                        </th>
                        <th className="border border-slate-300 px-2 py-2 bg-amber-50/60 text-amber-900">
                          연속 미처리 교원
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-extrabold text-slate-900">
                        <td className="border border-slate-300 px-2 py-2.5">
                          <div className="text-rose-700">
                            {report.privacySummary.totalFiles.toLocaleString()}건
                          </div>
                          <div className="mt-0.5 text-[11px] font-bold">
                            {report.privacySummary.filesDelta !== null ? (
                              <span
                                className={
                                  report.privacySummary.filesDelta > 0
                                    ? 'text-rose-600'
                                    : report.privacySummary.filesDelta < 0
                                      ? 'text-emerald-700'
                                      : 'text-slate-500'
                                }
                              >
                                {report.privacySummary.filesDelta > 0
                                  ? `전월 대비 ▲${report.privacySummary.filesDelta.toLocaleString()}건`
                                  : report.privacySummary.filesDelta < 0
                                    ? `전월 대비 ▼${Math.abs(report.privacySummary.filesDelta).toLocaleString()}건`
                                    : '전월과 동일'}
                              </span>
                            ) : (
                              <span className="text-slate-500 font-semibold">전월 데이터 없음</span>
                            )}
                          </div>
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5">
                          <div>{report.privacySummary.teacherCount}명</div>
                          {report.privacySummary.teachersDelta !== null && (
                            <div
                              className={`mt-0.5 text-[11px] font-bold ${
                                report.privacySummary.teachersDelta > 0
                                  ? 'text-rose-600'
                                  : report.privacySummary.teachersDelta < 0
                                    ? 'text-emerald-700'
                                    : 'text-slate-500'
                              }`}
                            >
                              {report.privacySummary.teachersDelta > 0
                                ? `▲${report.privacySummary.teachersDelta}명`
                                : report.privacySummary.teachersDelta < 0
                                  ? `▼${Math.abs(report.privacySummary.teachersDelta)}명`
                                  : '변동 없음'}
                            </div>
                          )}
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-[#2563EB]">
                          <div>{report.privacySummary.notifiedCount}명</div>
                          <div className="mt-0.5 text-[11px] font-bold text-slate-600">
                            ({report.privacySummary.notifiedPct.toFixed(1)}%)
                          </div>
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-emerald-700">
                          <div>{report.privacySummary.resolvedCount}명</div>
                          <div className="mt-0.5 text-[11px] font-bold text-slate-600">
                            ({report.privacySummary.resolvedPct.toFixed(1)}%)
                          </div>
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-amber-800">
                          <div>{report.privacySummary.consecutiveCount}명</div>
                          <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                            {report.privacySummary.hasPrevMonth
                              ? `${report.privacySummary.prevMonthKey} 대비`
                              : '전월 비교 대기'}
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {report.privacySummary.consecutiveTeacherNames.length > 0 && (
                    <p className="text-xs font-semibold text-amber-900 bg-amber-50/80 border border-amber-200 rounded-lg px-3 py-1.5">
                      <span className="font-extrabold">연속 미처리 교원({report.privacySummary.consecutiveCount}명):</span>{' '}
                      {report.privacySummary.consecutiveTeacherNames.join(', ')}
                    </p>
                  )}
                </div>

                {/* Privacy Detailed Target Table */}
                <div className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 border-b border-slate-300 pb-1">
                    2. 개인정보 미처리 대상자 상세 명단 ({report.privacyRows.length}명 · 총{' '}
                    {report.privacySummary.totalFiles.toLocaleString()}건)
                  </h3>
                  {report.privacyRows.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse border border-slate-300 text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-800 font-bold">
                            <th className="border border-slate-300 px-2 py-1.5 w-11 text-center whitespace-nowrap">
                              순위
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left w-36 whitespace-nowrap">
                              교원명
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left w-32 whitespace-nowrap">
                              IP 주소
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-right w-22 whitespace-nowrap">
                              미처리 건수
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-right w-20 whitespace-nowrap">
                              처리율
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-center w-24 whitespace-nowrap">
                              안내/조치 상태
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                              비고(메모)
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.privacyRows.map((row) => (
                            <tr
                              key={`${row.rank}-${row.ipAddress}-${row.teacherName}`}
                              className="break-inside-avoid"
                            >
                              <td className="border border-slate-300 px-2 py-1.5 text-center num-tabular font-bold">
                                {row.rank}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 font-bold text-slate-900">
                                <span>{row.teacherName}</span>
                                {row.consecutiveMonths >= 2 && (
                                  <span className="ml-1.5 inline-block rounded border border-amber-300 bg-amber-50 px-1 py-0 text-[10px] font-extrabold text-amber-800 whitespace-nowrap">
                                    {row.consecutiveMonths}개월 연속
                                  </span>
                                )}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 num-tabular whitespace-nowrap text-slate-700">
                                {row.ipAddress || '—'}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-right num-tabular font-extrabold text-rose-700 whitespace-nowrap">
                                {row.unprocessedCount.toLocaleString()}건
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-right num-tabular font-bold text-slate-700 whitespace-nowrap">
                                {row.completionRate.toFixed(1)}%
                              </td>
                              <td className="border border-slate-300 px-2 py-1.5 text-center whitespace-nowrap">
                                <span
                                  className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-bold ${getPrivacyActionBadgeClass(
                                    row.actionStatusLabel
                                  )}`}
                                >
                                  {row.actionStatusLabel}
                                </span>
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                                {row.memo || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-emerald-700 pl-1">
                      {month} 기준 저장된 개인정보 미처리 대상 교원이 없습니다.
                    </p>
                  )}
                </div>

                {/* ssamPC Remote Reset Guide Notice */}
                <div className="print-avoid-break rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700 leading-relaxed">
                  {PRIVACY_SSAMPC_RESET_GUIDE_LINE}
                </div>
              </section>
            )}

            {/* ==================== SECTION C: QUARTERLY STUDENT NETWORK ==================== */}
            {includeStudent && (
              <section
                className={`space-y-5 ${
                  includeTeacher || includePrivacy
                    ? 'border-t-2 border-slate-200 pt-6 print:border-t-0 print:pt-0 print-section-break'
                    : ''
                }`}
              >
                {isMultiSection && (
                  <div className="border-b-2 border-[#059669] pb-1.5">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                      {studentRoman}. 분기별 학생망 보안점검 현황 ({quarterLabel})
                    </h2>
                  </div>
                )}

                {/* Summary KPI Box */}
                <div className="print-avoid-break rounded-xl border border-slate-300 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                      1. 분기별 학생망 이행률 요약 ({quarterLabel}
                      {selectedStaff !== '전체' ? ` · ${selectedStaff}` : ''})
                    </h2>
                    <span className="num-tabular text-base sm:text-lg font-extrabold text-[#059669]">
                      이행률 {filteredStudentSummary.completionRate.toFixed(1)}%
                    </span>
                  </div>

                  <table className="w-full border-collapse border border-slate-300 bg-white text-center text-xs sm:text-sm num-tabular">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800 font-bold">
                        <th className="border border-slate-300 px-2 py-2">대상 구역</th>
                        <th className="border border-slate-300 px-2 py-2">완료 구역</th>
                        <th className="border border-slate-300 px-2 py-2">총 PC 대수</th>
                        <th className="border border-slate-300 px-2 py-2 text-emerald-800 bg-emerald-50/60">
                          완료 대수(80점 이상)
                        </th>
                        <th className="border border-slate-300 px-2 py-2 text-rose-800 bg-rose-50/60">
                          미완료 대수
                        </th>
                        <th className="border border-slate-300 px-2 py-2 bg-emerald-50 text-[#059669]">
                          이행률 (%)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-extrabold text-slate-900">
                        <td className="border border-slate-300 px-2 py-2.5">
                          {filteredStudentSummary.totalZones}곳
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-emerald-700">
                          {filteredStudentSummary.completedZones}곳
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5">
                          {filteredStudentSummary.totalPcs}대
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-emerald-700">
                          {filteredStudentSummary.checkedPcs}대
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-rose-700">
                          {filteredStudentSummary.remainingPcs}대
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 bg-emerald-50/70 text-[#059669]">
                          {filteredStudentSummary.completionRate.toFixed(1)}%
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Per-Staff Summary Table (shown when viewing 전체) */}
                {selectedStaff === '전체' && (
                  <div className="space-y-2">
                    <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 border-b border-slate-300 pb-1">
                      2. 담당 실무사별 점검 실적 ({report.staffStats.length}명)
                    </h3>
                    <table className="w-full border-collapse border border-slate-300 text-xs num-tabular">
                      <thead>
                        <tr className="bg-slate-100 text-slate-800 font-bold">
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left">담당 실무사</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-center">담당 구역</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-center">완료 구역</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-right">총 대수</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-right">완료 대수</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-right">미완료 대수</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-right">이행률 (%)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.staffStats.map((s) => (
                          <tr key={s.staffName}>
                            <td className="border border-slate-300 px-2.5 py-1.5 font-bold">
                              {s.staffName}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center">
                              {s.zoneCount}곳
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center">
                              {s.completedZoneCount}곳
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-right">
                              {s.totalPcs}대
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-right font-bold text-emerald-700">
                              {s.checkedPcs}대
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-right font-bold text-rose-700">
                              {s.remainingPcs}대
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-right font-extrabold">
                              {s.completionRate.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Per-Zone Detail Table */}
                <div className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 border-b border-slate-300 pb-1">
                    {selectedStaff === '전체' ? '3.' : '2.'} 학생망 구역별 세부 점검 현황 (
                    {filteredZones.length}개 구역)
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse border border-slate-300 text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-800 font-bold">
                          <th className="border border-slate-300 px-2 py-1.5 text-center whitespace-nowrap w-[38px]">
                            No
                          </th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left whitespace-nowrap w-[84px]">
                            담당 실무사
                          </th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left min-w-[240px] whitespace-nowrap print:min-w-0 print:whitespace-normal">
                            실습실 이름
                          </th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-right whitespace-nowrap w-[58px]">
                            총 대수
                          </th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-right whitespace-nowrap w-[54px]">
                            완료
                          </th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-right whitespace-nowrap w-[58px]">
                            미완료
                          </th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-right whitespace-nowrap w-[66px]">
                            이행률
                          </th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-center whitespace-nowrap w-[68px]">
                            상태
                          </th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                            현장 메모
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredZones.length > 0 ? (
                          filteredZones.map((z, idx) => (
                            <tr key={`${z.id}-${idx}`}>
                              <td className="border border-slate-300 px-2 py-1.5 text-center num-tabular whitespace-nowrap">
                                {idx + 1}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 font-semibold whitespace-nowrap">
                                {z.assignee}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 font-bold min-w-[240px] whitespace-nowrap print:min-w-0 print:whitespace-normal">
                                {z.name}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-right num-tabular whitespace-nowrap">
                                {z.totalCount}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-right num-tabular font-bold text-emerald-700 whitespace-nowrap">
                                {z.resolvedCompleted}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-right num-tabular font-bold text-rose-700 whitespace-nowrap">
                                {z.remainingCount}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-right num-tabular font-bold whitespace-nowrap">
                                {z.completionRate.toFixed(1)}%
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-center whitespace-nowrap">
                                <span
                                  className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${getZoneStatusBadgeClass(
                                    z.status
                                  )}`}
                                >
                                  {z.status}
                                </span>
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                                {z.memo || '—'}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td
                              colSpan={9}
                              className="border border-slate-300 px-3 py-4 text-center text-slate-500"
                            >
                              선택한 담당 실무사에게 배정된 실습실 구역이 없습니다.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Incomplete & Under-Score Individual PCs Detail */}
                <div className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 border-b border-slate-300 pb-1">
                    {selectedStaff === '전체' ? '4.' : '3.'} 미완료 · 취약 PC 상세 목록 (미이행 및 80점 미만 ·{' '}
                    {filteredIncompletePcs.length}대)
                  </h3>
                  {filteredIncompletePcs.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse border border-slate-300 text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-800 font-bold">
                            <th className="border border-slate-300 px-2 py-1.5 text-center whitespace-nowrap w-[38px]">
                              No
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left whitespace-nowrap w-[82px]">
                              담당 실무사
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left min-w-[230px] whitespace-nowrap print:min-w-0 print:whitespace-normal">
                              실습실 이름
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left whitespace-nowrap w-[112px] print:w-auto">
                              IP 주소
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left whitespace-nowrap w-[116px] print:w-auto">
                              컴퓨터 이름
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-center whitespace-nowrap w-[54px]">
                              점수
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-center whitespace-nowrap w-[76px]">
                              판정 상태
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                              취약 항목 상세
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredIncompletePcs.map((pc, idx) => (
                            <tr key={`${pc.ip}-${idx}`}>
                              <td className="border border-slate-300 px-2 py-1.5 text-center num-tabular whitespace-nowrap">
                                {idx + 1}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 font-semibold whitespace-nowrap">
                                {pc.assignee}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 font-bold min-w-[230px] whitespace-nowrap print:min-w-0 print:whitespace-normal">
                                {pc.labName}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 num-tabular whitespace-nowrap">
                                {pc.ip}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 num-tabular whitespace-nowrap print:whitespace-normal">
                                {pc.computerName || '—'}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-center num-tabular font-bold whitespace-nowrap">
                                {pc.score !== null ? `${pc.score}점` : '—'}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-center whitespace-nowrap">
                                <span
                                  className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                                    pc.status === '점수미달'
                                      ? 'bg-violet-50 text-violet-700 border-violet-300'
                                      : 'bg-rose-50 text-rose-700 border-rose-300'
                                  }`}
                                >
                                  {pc.status}
                                </span>
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                                {pc.vulnerableDetail}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-emerald-700 pl-1">
                      {studentIpChecks.length === 0
                        ? '연동된 개별 PC 점검 이력이 없습니다. (실습실 IP 기준표 및 내PC지키미 결과 업로드 후 표시됩니다.)'
                        : '미이행 또는 80점 미만 취약 PC가 없습니다. (전원 이행완료)'}
                    </p>
                  )}
                </div>
              </section>
            )}

            <footer className="pt-3 border-t border-slate-200 flex items-center justify-between text-[11px] font-medium text-slate-500 num-tabular">
              <span>{SCHOOL_NAME} · 보안ON 정보보안 점검 관리시스템</span>
              <span>출력일시: {report.generatedAt}</span>
            </footer>
          </article>
        </div>

        {/* Floating Scroll-to-Top Button (Excluded from print) */}
        <button
          type="button"
          onClick={handleScrollToTop}
          aria-label="보고서 최상단으로 이동"
          aria-hidden={!showScrollTop}
          tabIndex={showScrollTop ? 0 : -1}
          title="맨 위로 이동"
          className={`print:hidden absolute right-5 bottom-5 sm:right-7 sm:bottom-6 z-20 flex flex-col items-center justify-center gap-0.5 w-12 h-12 rounded-full bg-slate-900/90 text-white shadow-lg ring-1 ring-white/20 backdrop-blur-xs hover:bg-[#059669] active:scale-95 transition-all duration-200 cursor-pointer ${
            showScrollTop
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 translate-y-3 pointer-events-none'
          }`}
        >
          <ArrowUp className="w-4 h-4 shrink-0" strokeWidth={2.5} />
          <span className="text-[10px] font-extrabold leading-none tracking-tight">Top</span>
        </button>
      </div>
    </div>
  );
};
