import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import type {
  StudentIpCheckRecord,
  StudentZoneRecord,
  StudentZoneStatus,
  TeacherCheckStatus,
  TeacherRecord,
} from '../types/boan';
import {
  buildOfficialReportData,
  CANONICAL_STAFF_LIST,
  compareStaffName,
  downloadOfficialReportPdf,
  downloadOfficialReportXlsx,
  printOfficialReport,
  SCHOOL_NAME,
} from '../utils/reportExportHelper';
import {
  formatKoreanMonthLabel,
  formatKoreanQuarterLabel,
  summarizeStudentZones,
} from '../utils/statsHelper';

interface OfficialReportModalProps {
  open: boolean;
  initialTab?: 'teacher' | 'student';
  month: string;
  quarter: string;
  teachers: TeacherRecord[];
  zones: StudentZoneRecord[];
  studentIpChecks: StudentIpCheckRecord[];
  onClose: () => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

type ReportTab = 'teacher' | 'student';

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
  initialTab = 'teacher',
  month,
  quarter,
  teachers,
  zones,
  studentIpChecks,
  onClose,
  onNotify,
}) => {
  const [activeReportTab, setActiveReportTab] = useState<ReportTab>(initialTab);
  const [selectedStaff, setSelectedStaff] = useState<string>('전체');
  const [isExportingXlsx, setIsExportingXlsx] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const printableRef = useRef<HTMLElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Sync default report tab when modal opens
  useEffect(() => {
    if (open) {
      setActiveReportTab(initialTab);
      setSelectedStaff('전체');
      setShowScrollTop(false);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }
  }, [open, initialTab]);

  // Reset scroll position when switching report tab or staff filter
  useEffect(() => {
    if (!open) return;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    setShowScrollTop(false);
  }, [open, activeReportTab, selectedStaff]);

  const report = useMemo(
    () => buildOfficialReportData(month, quarter, teachers, zones, studentIpChecks),
    [month, quarter, teachers, zones, studentIpChecks]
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

  const handleDownloadXlsx = async () => {
    if (isExportingXlsx) return;
    setIsExportingXlsx(true);
    try {
      const filename = await downloadOfficialReportXlsx(report, teachers);
      onNotify(
        `엑셀 파일(${filename})을 다운로드했습니다. (3개 시트: 학생망 요약·미완료 취약PC·교사망 현황)`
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

  const handleDownloadPdf = async () => {
    if (isExportingPdf || !printableRef.current) return;
    setIsExportingPdf(true);
    try {
      const filename = await downloadOfficialReportPdf(printableRef.current, {
        month,
        quarter,
      });
      onNotify(`PDF 파일(${filename})을 다운로드했습니다.`);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'PDF 파일 생성 중 오류가 발생했습니다. 우측 상단 [인쇄] 버튼을 이용해 주세요.',
        'error'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintFallback = () => {
    if (!printableRef.current) return;
    try {
      const title =
        activeReportTab === 'teacher'
          ? `${SCHOOL_NAME}_월간교사망_증빙요약표_${month}`
          : `${SCHOOL_NAME}_분기별학생망_증빙요약표_${quarter}`;
      printOfficialReport(printableRef.current, { title });
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : '현재 환경에서는 인쇄 창을 열 수 없습니다. [PDF 다운로드 (.pdf)] 버튼을 이용해 주세요.',
        'error'
      );
    }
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
              증빙 요약표 · 결재 보고서 출력
            </h2>
            <p className="mt-0.5 text-xs sm:text-[13px] font-medium text-slate-600 num-tabular">
              {SCHOOL_NAME} · 월간 교사망 {month} · 분기별 학생망 {quarter}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadXlsx}
              disabled={isExportingXlsx}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-[#059669] px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#047857] disabled:opacity-60 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              title="학생망 구역요약 · 미완료/취약 PC 상세 · 교사망 월간현황 3개 시트 엑셀 다운로드"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              {isExportingXlsx ? '엑셀 생성 중...' : '엑셀 다운로드 (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-[#4F46E5] px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#4338CA] disabled:opacity-60 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              title="현재 증빙 요약표 전체를 A4 규격 PDF 파일로 즉시 다운로드"
            >
              {isExportingPdf ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4 shrink-0" />
              )}
              {isExportingPdf ? 'PDF 생성 중...' : 'PDF 다운로드 (.pdf)'}
            </button>
            <button
              type="button"
              onClick={handlePrintFallback}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-900 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              title="PC 브라우저 인쇄 미리보기 및 A4 PDF 저장"
            >
              <Printer className="w-4 h-4 shrink-0" />
              인쇄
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

        {/* Report Tab Switcher + Student Staff Filter (Hidden on Print) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-2.5 border-b border-slate-200 bg-white print:hidden">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80"
              role="tablist"
              aria-label="증빙 요약표 대상 망 선택"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeReportTab === 'teacher'}
                onClick={() => setActiveReportTab('teacher')}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-bold transition-colors cursor-pointer whitespace-nowrap num-tabular ${
                  activeReportTab === 'teacher'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                월간 교사망 ({month})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeReportTab === 'student'}
                onClick={() => setActiveReportTab('student')}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-bold transition-colors cursor-pointer whitespace-nowrap num-tabular ${
                  activeReportTab === 'student'
                    ? 'bg-[#059669] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                분기별 학생망 ({quarter})
              </button>
            </div>

            {activeReportTab === 'student' && (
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
            현재 보고 있는 요약표 전체를 A4 규격 PDF 파일로 즉시 다운로드합니다.
          </span>
        </div>

        {/* Printable Official Document Area */}
        <div
          ref={scrollContainerRef}
          onScroll={handleReportScroll}
          className="flex-1 overflow-y-auto bg-slate-100/70 p-3 sm:p-5 print:overflow-visible print:bg-white print:p-0"
        >
          <article
            ref={printableRef}
            id="official-report-printable"
            className="mx-auto w-full max-w-[1160px] rounded-xl border border-slate-300 bg-white p-5 sm:p-7 shadow-sm space-y-6 text-slate-900 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
          >
            {/* Official A4 Document Header + 결재란 */}
            <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-extrabold tracking-wide text-slate-600">
                  <span className="inline-block rounded border border-slate-400 bg-slate-100 px-2 py-0.5 text-slate-900">
                    {SCHOOL_NAME}
                  </span>
                  <span>내PC지키미 정보보안 점검 증빙 보고서</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  {activeReportTab === 'teacher'
                    ? `월간 교사망 보안점검 증빙 요약표 (${monthLabel})`
                    : `분기별 학생망 보안점검 증빙 요약표 (${quarterLabel})`}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px] font-semibold text-slate-700 num-tabular pt-0.5">
                  <span>
                    {activeReportTab === 'teacher'
                      ? `기준 월: ${monthLabel} (${month})`
                      : `기준 분기: ${quarterLabel} (${quarter})`}
                  </span>
                  {activeReportTab === 'student' && selectedStaff !== '전체' && (
                    <>
                      <span>·</span>
                      <span className="font-extrabold text-[#059669]">
                        담당 실무사: {selectedStaff}
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span>출력일시: {report.generatedAt}</span>
                </div>
              </div>

              {/* 결재란 */}
              <table className="border-collapse border border-slate-400 text-center text-xs shrink-0 self-start">
                <thead>
                  <tr className="bg-slate-100">
                    <th rowSpan={2} className="border border-slate-400 px-2 py-1 font-bold w-8">
                      결<br />재
                    </th>
                    <th className="border border-slate-400 px-3 py-1 font-bold w-16">담당</th>
                    <th className="border border-slate-400 px-3 py-1 font-bold w-16">부장</th>
                    <th className="border border-slate-400 px-3 py-1 font-bold w-16">교감</th>
                    <th className="border border-slate-400 px-3 py-1 font-bold w-16">교장</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="h-11">
                    <td className="border border-slate-400" />
                    <td className="border border-slate-400" />
                    <td className="border border-slate-400" />
                    <td className="border border-slate-400" />
                  </tr>
                </tbody>
              </table>
            </header>

            {/* ==================== TAB 1: MONTHLY TEACHER NETWORK ==================== */}
            {activeReportTab === 'teacher' && (
              <section className="space-y-5">
                {/* Summary KPI Box */}
                <div className="rounded-xl border border-slate-300 bg-slate-50/70 p-4 space-y-3">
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

            {/* ==================== TAB 2: QUARTERLY STUDENT NETWORK ==================== */}
            {activeReportTab === 'student' && (
              <section className="space-y-5">
                {/* Summary KPI Box */}
                <div className="rounded-xl border border-slate-300 bg-slate-50/70 p-4 space-y-3">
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
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left min-w-[240px] whitespace-nowrap">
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
                              <td className="border border-slate-300 px-2.5 py-1.5 font-bold min-w-[240px] whitespace-nowrap">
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
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left min-w-[230px] whitespace-nowrap">
                              실습실 이름
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left whitespace-nowrap w-[112px]">
                              IP 주소
                            </th>
                            <th className="border border-slate-300 px-2.5 py-1.5 text-left whitespace-nowrap w-[116px]">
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
                              <td className="border border-slate-300 px-2.5 py-1.5 font-bold min-w-[230px] whitespace-nowrap">
                                {pc.labName}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 num-tabular whitespace-nowrap">
                                {pc.ip}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 num-tabular whitespace-nowrap">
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

        {/* Floating Scroll-to-Top Button (Strictly excluded from PDF capture & print) */}
        <button
          type="button"
          onClick={handleScrollToTop}
          data-html2canvas-ignore="true"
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
