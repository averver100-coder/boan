import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { TeacherMasterRecord, TeacherRecord } from '../types/boan';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  buildPrivacyManagerReportText,
  downloadPrivacySampleCsv,
  filterPrivacyRows,
  getPrivacyFilterLabel,
  matchPrivacyRowsAgainstRoster,
  parsePrivacyReportFile,
  type PrivacyFilterKey,
  type PrivacyMasterMatchKind,
  type PrivacyParseResult,
} from '../utils/privacyParser';
import { calcPct, formatKoreanMonthLabel } from '../utils/statsHelper';

interface PrivacyUnprocessedSectionProps {
  month: string;
  teachers: TeacherRecord[];
  allTeachers: TeacherRecord[];
  masterTeachers: TeacherMasterRecord[];
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

const MATCH_BADGE_MAP: Record<
  PrivacyMasterMatchKind,
  { label: string; className: string }
> = {
  exact: {
    label: 'IP·이름 일치',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  ip: {
    label: 'IP 일치',
    className: 'bg-blue-50 text-[#2563EB] border-blue-200',
  },
  name: {
    label: '이름 일치',
    className: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  unmatched: {
    label: '미등록 확인필요',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

export const PrivacyUnprocessedSection: React.FC<PrivacyUnprocessedSectionProps> = ({
  month,
  teachers,
  allTeachers,
  masterTeachers,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parseResult, setParseResult] = useState<PrivacyParseResult | null>(null);
  const [parsing, setParsing] = useState<boolean>(false);
  const [parseError, setParseError] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [filter, setFilter] = useState<PrivacyFilterKey>('unprocessed_gt0');
  const [matchFilter, setMatchFilter] = useState<'all' | 'matched' | 'unmatched'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [includeComputerName, setIncludeComputerName] = useState<boolean>(true);
  const [customReportText, setCustomReportText] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState<boolean>(false);

  // Re-match against latest roster whenever master/monthly data changes
  const matchedRows = useMemo(() => {
    if (!parseResult) return [];
    return matchPrivacyRowsAgainstRoster(parseResult.rows, {
      teachers,
      allTeachers,
      masterTeachers,
    });
  }, [parseResult, teachers, allTeachers, masterTeachers]);

  const counts = useMemo(() => {
    const totalPcs = matchedRows.length;
    const unprocessedGt0 = matchedRows.filter((r) => r.unprocessedCount > 0);
    const rateLt100 = matchedRows.filter(
      (r) => r.processRate < 100 || r.unprocessedCount > 0
    );
    const unprocessedGe5 = matchedRows.filter((r) => r.unprocessedCount >= 5);
    const totalUnprocessedFiles = unprocessedGt0.reduce(
      (sum, r) => sum + r.unprocessedCount,
      0
    );
    const completedPcs = Math.max(0, totalPcs - unprocessedGt0.length);
    const matchedUnprocessed = unprocessedGt0.filter(
      (r) => r.matchKind !== 'unmatched'
    ).length;
    const unmatchedUnprocessed = unprocessedGt0.length - matchedUnprocessed;

    return {
      totalPcs,
      completedPcs,
      completedPct: calcPct(completedPcs, totalPcs),
      unprocessedGt0Count: unprocessedGt0.length,
      rateLt100Count: rateLt100.length,
      unprocessedGe5Count: unprocessedGe5.length,
      totalUnprocessedFiles,
      matchedUnprocessed,
      unmatchedUnprocessed,
    };
  }, [matchedRows]);

  const filteredRows = useMemo(
    () => filterPrivacyRows(matchedRows, filter, matchFilter, searchQuery),
    [matchedRows, filter, matchFilter, searchQuery]
  );

  const generatedReportText = useMemo(
    () =>
      buildPrivacyManagerReportText({
        month,
        allRows: matchedRows,
        filteredRows,
        filter,
        includeComputerName,
      }),
    [month, matchedRows, filteredRows, filter, includeComputerName]
  );

  const effectiveReportText =
    customReportText !== null ? customReportText : generatedReportText;

  const handleProcessFile = async (file: File) => {
    setParsing(true);
    setParseError('');
    setCustomReportText(null);
    try {
      const result = await parsePrivacyReportFile(file, {
        teachers,
        allTeachers,
        masterTeachers,
      });
      setParseResult(result);
      setFilter('unprocessed_gt0');
      setMatchFilter('all');
      setSearchQuery('');
      const unprocCount = result.rows.filter((r) => r.unprocessedCount > 0).length;
      onNotify(
        `${file.name} 분석 완료 — 전체 ${result.totalRowsParsed}대 중 미처리 ${unprocCount}명 추출`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : '파일을 분석하지 못했습니다. 엑셀(.xlsx) 또는 CSV 형식을 확인해 주세요.';
      setParseError(msg);
      onNotify(msg, 'error');
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleProcessFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleProcessFile(file);
    }
  };

  const handleResetFile = () => {
    setParseResult(null);
    setParseError('');
    setCustomReportText(null);
    setSearchQuery('');
    setFilter('unprocessed_gt0');
    setMatchFilter('all');
  };

  const handleCopyManagerReport = async () => {
    if (!parseResult) {
      onNotify('먼저 개인정보 보관 건수(.xlsx / .csv) 파일을 업로드해 주세요.', 'error');
      return;
    }
    const ok = await copyTextToClipboard(effectiveReportText);
    if (ok) {
      setCopiedJustNow(true);
      setTimeout(() => setCopiedJustNow(false), 2200);
      onNotify(
        `정보부부장 보고용 문구(${formatKoreanMonthLabel(month)} · ${filteredRows.length}명)를 복사했습니다.`
      );
    } else {
      onNotify(
        '자동 복사가 차단되었습니다. 아래 보고용 문구 입력창에서 직접 복사해 주세요.',
        'error'
      );
    }
  };

  const filterButtons: Array<{
    key: PrivacyFilterKey;
    label: string;
    count: number;
  }> = [
    {
      key: 'unprocessed_gt0',
      label: '미처리 1건 이상 전체',
      count: counts.unprocessedGt0Count,
    },
    {
      key: 'rate_lt100',
      label: '처리율 100% 미만',
      count: counts.rateLt100Count,
    },
    {
      key: 'unprocessed_ge5',
      label: '미처리 5건 이상',
      count: counts.unprocessedGe5Count,
    },
    {
      key: 'all',
      label: '전체 PC 보기',
      count: counts.totalPcs,
    },
  ];

  const totalRosterCount = Math.max(teachers.length, masterTeachers.length);

  return (
    <div className="space-y-6">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* 1. File Upload & Column Detection Panel */}
      <section className="rounded-2xl border border-indigo-200/80 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-200">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/80 shrink-0 mt-0.5">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-[17px] font-extrabold text-slate-900 tracking-tight">
                월말 개인정보 미처리 점검 ({formatKoreanMonthLabel(month)})
              </h2>
              <p className="mt-0.5 text-[13px] font-medium text-slate-600 num-tabular">
                개인정보 보관 건수 파일(.xlsx / .csv)을 올리면 미처리 PC만 추출해 교원명 자동 정제, 마스터 대조(기준 {totalRosterCount}명), 부장 보고용 문구를 생성합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={downloadPrivacySampleCsv}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4 text-slate-600" />
              <span>샘플 CSV 다운로드</span>
            </button>

            {parseResult && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs sm:text-sm font-bold text-indigo-700 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>다른 파일 올리기</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetFile}
                  className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border border-slate-300 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-colors cursor-pointer"
                  title="업로드 결과 초기화"
                  aria-label="업로드 결과 초기화"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Upload Dropzone (before upload) OR Loaded File Meta Bar */}
        {!parseResult ? (
          <div className="p-5 sm:p-6 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all cursor-pointer ${
                isDragging
                  ? 'border-[#2563EB] bg-blue-50/80'
                  : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/35'
              }`}
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-slate-200 text-indigo-600 shadow-2xs">
                <Upload className="w-6 h-6" />
              </div>
              <div className="mt-3.5 text-base font-extrabold text-slate-900">
                {parsing
                  ? '파일을 분석하고 있습니다...'
                  : '개인정보 보관 건수 엑셀(.xlsx) 또는 CSV 파일을 끌어다 놓거나 클릭하세요'}
              </div>
              <p className="mt-1.5 text-sm font-medium text-slate-600">
                UTF-8 · EUC-KR 한글 CSV 및 Excel(.xlsx / .xls) 자동 인식 · 브라우저 내에서 안전하게 처리됩니다.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-5 py-2 text-sm font-bold text-white shadow-sm">
                <FileSpreadsheet className="w-4 h-4" />
                <span>파일 선택하기 (.xlsx / .csv)</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600 px-1">
              <span>자동 정제 규칙: 앞부분 ‘AI-’ 제거 · 끝부분 ‘선생님 / T-LT / T-DT / O-DT / T / LT / DT / AT’ 접미사 정리</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>자동 추출 기본값: 미처리 파일 개수 &gt; 0 (내림차순 정렬)</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 px-5 sm:px-6 py-3.5 text-xs sm:text-[13px] font-semibold text-slate-700 num-tabular">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-extrabold text-slate-900">{parseResult.fileName}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>시트: {parseResult.sheetName}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>총 {parseResult.totalRowsParsed}행 분석 (헤더 {parseResult.headerRowNumber}행)</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
              <span>컴퓨터열: {parseResult.detectedColumns.computerName}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>미처리열: {parseResult.detectedColumns.unprocessedCount}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>처리율열: {parseResult.detectedColumns.processRate}</span>
            </div>
          </div>
        )}

        {parseError && (
          <div className="mx-5 sm:mx-6 mb-5 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-900">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}
      </section>

      {/* 2. KPI Summary Strip + Table + Manager Report (Shown after upload) */}
      {parseResult && (
        <>
          {/* KPI Summary Strip */}
          <section
            aria-label="개인정보 미처리 핵심 요약"
            className="rounded-2xl border border-indigo-200/80 bg-white shadow-xs overflow-hidden"
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">전체 분석 PC</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      counts.totalPcs === 0 ? 'text-[#334155]' : 'text-slate-900'
                    }`}
                  >
                    {counts.totalPcs}
                  </span>
                  <span className="text-sm font-bold text-slate-600">대</span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  처리 완료 {counts.completedPcs}대 (미처리 0건)
                </p>
              </div>

              <div className="p-5 sm:p-6 bg-rose-50/40">
                <div className="text-sm font-bold text-rose-950">미처리 발생 대상</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      counts.unprocessedGt0Count === 0
                        ? 'text-[#334155]'
                        : 'text-rose-600'
                    }`}
                  >
                    {counts.unprocessedGt0Count}
                  </span>
                  <span className="text-sm font-bold text-rose-900">명</span>
                </div>
                <p className="mt-2 text-[13px] font-semibold text-rose-900/80 num-tabular">
                  미처리 파일 총 {counts.totalUnprocessedFiles}건
                </p>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-sm font-bold text-slate-700">마스터 명단 대조</div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      counts.matchedUnprocessed === 0
                        ? 'text-[#334155]'
                        : 'text-[#2563EB]'
                    }`}
                  >
                    {counts.matchedUnprocessed}
                  </span>
                  <span className="num-tabular text-base font-bold text-slate-500">
                    / {counts.unprocessedGt0Count}명 일치
                  </span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-slate-600 num-tabular">
                  미등록 확인필요{' '}
                  <strong
                    className={
                      counts.unmatchedUnprocessed === 0
                        ? 'text-[#334155]'
                        : 'text-amber-700'
                    }
                  >
                    {counts.unmatchedUnprocessed}명
                  </strong>
                </p>
              </div>

              <div className="p-5 sm:p-6 bg-blue-50/40">
                <div className="text-sm font-bold text-blue-950">전원 완료율</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span
                    className={`num-tabular text-3xl sm:text-[34px] font-extrabold leading-none ${
                      counts.completedPct === 0
                        ? 'text-[#334155]'
                        : counts.completedPct >= 100
                          ? 'text-emerald-600'
                          : 'text-[#2563EB]'
                    }`}
                  >
                    {counts.completedPct.toFixed(1)}
                  </span>
                  <span className="text-sm font-bold text-blue-900">%</span>
                </div>
                <p className="mt-2 text-[13px] font-semibold text-blue-900/80 num-tabular">
                  처리율 100% 미만 {counts.rateLt100Count}대
                </p>
              </div>
            </div>
          </section>

          {/* 3. Unprocessed Extraction Table */}
          <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 num-tabular">
                    개인정보 미처리 대상 목록 ({filteredRows.length}명)
                  </h3>
                  <p className="text-xs sm:text-[13px] font-medium text-slate-600 mt-0.5">
                    미처리 파일 개수 내림차순으로 정렬되며, 컴퓨터 이름에서 교원명을 자동 정제해 기존 명단과 대조합니다.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyManagerReport}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-4 py-2 text-sm font-bold text-white hover:from-[#1D4ED8] hover:to-[#4338CA] shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedJustNow ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <ClipboardCopy className="w-4 h-4" />
                )}
                <span>{copiedJustNow ? '복사 완료!' : '보고용 문구 복사'}</span>
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/50">
              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80"
                  role="group"
                  aria-label="개인정보 미처리 필터"
                >
                  {filterButtons.map((btn) => {
                    const active = filter === btn.key;
                    return (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={() => {
                          setFilter(btn.key);
                          setCustomReportText(null);
                        }}
                        className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>{btn.label}</span>
                        <span
                          className={`num-tabular text-xs font-extrabold ${
                            btn.count === 0
                              ? 'text-[#334155]'
                              : active && btn.key !== 'all'
                                ? 'text-rose-600'
                                : 'text-slate-700'
                          }`}
                        >
                          {btn.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <select
                  value={matchFilter}
                  onChange={(e) => {
                    setMatchFilter(e.target.value as 'all' | 'matched' | 'unmatched');
                    setCustomReportText(null);
                  }}
                  aria-label="마스터 대조 필터"
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-[13px] font-bold text-slate-800 focus:border-[#2563EB] focus:outline-none cursor-pointer"
                >
                  <option value="all">마스터 대조: 전체</option>
                  <option value="matched">기존 명단 일치만</option>
                  <option value="unmatched">미등록 확인필요만</option>
                </select>
              </div>

              <div className="relative w-full xl:w-64 shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="교원명 · 컴퓨터명 · IP 검색"
                  aria-label="개인정보 미처리 대상 검색"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-9 py-2 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none"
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

            {/* Table Body or Empty State */}
            {filteredRows.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-3">
                {counts.unprocessedGt0Count === 0 && filter === 'unprocessed_gt0' ? (
                  <>
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="text-[15px] font-extrabold text-slate-900">
                      미처리 파일이 0건입니다 — 전 교원 처리 완료!
                    </div>
                    <p className="text-sm font-medium text-slate-600">
                      업로드한 전체 {counts.totalPcs}대 PC 모두 미처리 파일이 없습니다. 아래 보고용 문구를 그대로 복사해 보고하실 수 있습니다.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-[15px] font-extrabold text-slate-900">
                      현재 필터 조건에 해당하는 항목이 없습니다
                    </div>
                    <p className="text-sm font-medium text-slate-600">
                      기준({getPrivacyFilterLabel(filter)})을 변경하거나 검색어를 지워 전체 목록을 확인해 보세요.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFilter('all');
                        setMatchFilter('all');
                        setSearchQuery('');
                        setCustomReportText(null);
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      전체 PC 보기 ({counts.totalPcs}대)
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
                      <th className="px-4 py-3.5 min-w-[140px]">교원명 (자동 정제)</th>
                      <th className="px-4 py-3.5 min-w-[170px]">컴퓨터 이름 (원본)</th>
                      <th className="px-4 py-3.5 min-w-[130px]">IP 주소</th>
                      <th className="px-4 py-3.5 text-right min-w-[120px]">미처리 파일</th>
                      <th className="px-4 py-3.5 min-w-[170px]">처리율</th>
                      <th className="px-5 py-3.5 min-w-[155px]">기존 명단 대조</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/75 text-sm">
                    {filteredRows.map((row, idx) => {
                      const rank = idx + 1;
                      const badge = MATCH_BADGE_MAP[row.matchKind];
                      const displayIp = row.ipAddress || row.matchedRosterIp || '-';
                      const ipFromRoster = !row.ipAddress && Boolean(row.matchedRosterIp);
                      const showMasterNameHint =
                        row.matchedRosterName &&
                        row.matchedRosterName.trim().toLowerCase() !==
                          row.cleanedName.trim().toLowerCase();

                      return (
                        <tr
                          key={row.id}
                          className="min-h-[56px] odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/45 transition-colors"
                        >
                          <td className="px-4 py-3.5 text-center whitespace-nowrap">
                            <span
                              className={`num-tabular text-[15px] font-extrabold ${
                                row.unprocessedCount > 0 && rank <= 3
                                  ? 'text-rose-600'
                                  : 'text-[#334155]'
                              }`}
                            >
                              {rank}
                            </span>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="text-[15px] font-extrabold text-slate-900">
                              {row.cleanedName}
                            </div>
                            {showMasterNameHint && (
                              <div className="text-xs font-semibold text-[#2563EB] mt-0.5">
                                마스터 명단: {row.matchedRosterName}
                              </div>
                            )}
                            {!showMasterNameHint && (row.department || row.matchedRosterDept) && (
                              <div className="text-xs font-medium text-slate-500 mt-0.5">
                                {row.department || row.matchedRosterDept}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="num-tabular text-[13px] font-semibold text-slate-700">
                              {row.computerName}
                            </span>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="num-tabular font-bold text-slate-800">
                              {displayIp}
                            </div>
                            {ipFromRoster && (
                              <div className="text-[11px] font-semibold text-slate-500">
                                명단 IP 보완
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-right whitespace-nowrap num-tabular">
                            <div
                              className={`text-base font-extrabold ${
                                row.unprocessedCount === 0
                                  ? 'text-[#334155]'
                                  : row.unprocessedCount >= 5
                                    ? 'text-rose-700'
                                    : 'text-rose-600'
                              }`}
                            >
                              {row.unprocessedCount}건
                            </div>
                            {row.totalFileCount !== null && (
                              <div className="text-xs font-semibold text-slate-500">
                                전체 {row.totalFileCount}건 중
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    row.processRate >= 100
                                      ? 'bg-emerald-600'
                                      : row.processRate >= 70
                                        ? 'bg-amber-500'
                                        : 'bg-rose-500'
                                  }`}
                                  style={{ width: `${Math.min(100, row.processRate)}%` }}
                                />
                              </div>
                              <span
                                className={`num-tabular text-sm font-extrabold w-14 text-right ${
                                  row.processRate === 0
                                    ? 'text-[#334155]'
                                    : row.processRate >= 100
                                      ? 'text-emerald-700'
                                      : row.processRate < 70
                                        ? 'text-rose-600'
                                        : 'text-amber-700'
                                }`}
                              >
                                {row.processRate.toFixed(1)}%
                              </span>
                            </div>
                          </td>

                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-extrabold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              {row.matchedRosterStatus && (
                                <span className="text-[11px] font-semibold text-slate-500">
                                  {row.matchedSource === 'monthly' ? '월간 명단' : '마스터'} ·{' '}
                                  {row.matchedRosterStatus}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 4. Department Head Report Auto-Generator Card */}
          <section className="rounded-2xl border border-blue-200/90 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-blue-50/40">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  정보부부장 보고용 문구 자동 생성
                </h3>
                <p className="text-[13px] font-medium text-slate-600 mt-0.5 num-tabular">
                  선택된 기준 월({formatKoreanMonthLabel(month)})과 현재 필터({getPrivacyFilterLabel(filter)} · {filteredRows.length}명) 기준으로 자동 작성됩니다.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <label className="inline-flex items-center gap-2 min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeComputerName}
                    onChange={(e) => {
                      setIncludeComputerName(e.target.checked);
                      setCustomReportText(null);
                    }}
                    className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                  />
                  <span>컴퓨터명 함께 표기</span>
                </label>

                {customReportText !== null && (
                  <button
                    type="button"
                    onClick={() => setCustomReportText(null)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>자동 문구 초기화</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyManagerReport}
                  className="inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] px-5 py-2 text-sm font-bold text-white hover:from-[#1D4ED8] hover:to-[#4338CA] shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedJustNow ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <ClipboardCopy className="w-4 h-4" />
                  )}
                  <span>{copiedJustNow ? '복사 완료!' : '보고용 문구 복사'}</span>
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              <textarea
                value={effectiveReportText}
                onChange={(e) => setCustomReportText(e.target.value)}
                rows={Math.min(18, Math.max(9, effectiveReportText.split('\n').length + 1))}
                aria-label="정보부부장 보고용 본문"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-900 font-sans num-tabular focus:bg-white focus:border-[#2563EB] focus:outline-none resize-y"
              />
              <p className="mt-2 text-xs font-medium text-slate-500">
                필요한 경우 위 본문에서 직접 문구를 수정한 뒤 [보고용 문구 복사] 버튼을 눌러 쿨메신저나 업무메일에 바로 붙여넣으세요.
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
