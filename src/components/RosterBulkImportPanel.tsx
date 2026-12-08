import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Download,
  FileSpreadsheet,
  History,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  StudentZoneMasterRecord,
  StudentZoneRecord,
  TeacherCheckStatus,
  TeacherMasterRecord,
  TeacherRecord,
} from '../types/boan';
import {
  extractTeachersFromResponse,
  extractZonesFromResponse,
  gasGet,
} from '../utils/api.js';
import {
  type TeacherImportPreviewItem,
  buildTeacherImportPreviewItems,
  downloadStudentSampleCsv,
  downloadTeacherSampleCsv,
  getPreviousMonth,
  getPreviousQuarter,
  parseStudentImportText,
  parseTeacherImportText,
  readCsvFileText,
  resolveTeacherIp,
  summarizeStudentImportByStaff,
} from '../utils/importParser';

export type ImportMergeMode = 'append' | 'replace';
export type TeacherImportApplyMode = 'smart' | 'replace';

export interface UploadedCsvPayload {
  text: string;
  fileName: string;
  nonce: number;
}

export interface TeacherBulkApplyPayload {
  mode: TeacherImportApplyMode;
  renames: Array<{
    masterId: string;
    newName: string;
    ipAddress: string;
    defaultStatus: TeacherCheckStatus;
    memo: string;
  }>;
  additions: TeacherMasterRecord[];
  replacementRows: TeacherMasterRecord[];
}

/* -------------------------------------------------------------------------- */
/*  Tab 1: Teacher CSV Upload & Diff Preview Panel (Teachers_Master)          */
/* -------------------------------------------------------------------------- */

interface TeacherBulkImportPanelProps {
  month: string;
  existingMasters: TeacherMasterRecord[];
  uploadedCsv?: UploadedCsvPayload | null;
  saving: boolean;
  onClose: () => void;
  onApply: (
    payload: TeacherBulkApplyPayload,
    saveImmediately: boolean
  ) => Promise<void>;
}

type PreviewFilterTab = 'all' | 'rename' | 'new' | 'flagged' | 'same';

export const TeacherBulkImportPanel: React.FC<TeacherBulkImportPanelProps> = ({
  month,
  existingMasters,
  uploadedCsv,
  saving,
  onClose,
  onApply,
}) => {
  const [rawText, setRawText] = useState('');
  const [applyMode, setApplyMode] = useState<TeacherImportApplyMode>('smart');
  const [previewFilter, setPreviewFilter] = useState<PreviewFilterTab>('all');
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [prevLoading, setPrevLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const prevMonth = useMemo(() => getPreviousMonth(month), [month]);
  const parsed = useMemo(() => parseTeacherImportText(rawText), [rawText]);

  const [previewItems, setPreviewItems] = useState<TeacherImportPreviewItem[]>([]);

  useEffect(() => {
    if (!uploadedCsv) return;
    setRawText(uploadedCsv.text);
    setSourceLabel(`CSV 파일: ${uploadedCsv.fileName}`);
    setApplyMode('smart');
    setErrorMsg('');
  }, [uploadedCsv]);

  useEffect(() => {
    const built = buildTeacherImportPreviewItems(parsed.rows, existingMasters);
    setPreviewItems(built);
    setPreviewFilter('all');
  }, [parsed.rows, existingMasters]);

  const stats = useMemo(() => {
    let renameTotal = 0;
    let renameUpdateCount = 0;
    let newTotal = 0;
    let newSelectedCount = 0;
    let sameTotal = 0;
    let flaggedTotal = 0;
    let replaceSelectedCount = 0;

    previewItems.forEach((item) => {
      if (item.diffKind === 'rename') {
        renameTotal += 1;
        if (item.selected && item.renameDecision === 'update') {
          renameUpdateCount += 1;
        }
      } else if (item.diffKind === 'new') {
        newTotal += 1;
        if (item.selected) {
          newSelectedCount += 1;
        }
      } else {
        sameTotal += 1;
      }

      if (item.isPublicOrFacility || item.isMultiIp || item.isDuplicateIpInImport) {
        flaggedTotal += 1;
      }

      if (item.selected || (applyMode === 'replace' && item.diffKind === 'same')) {
        replaceSelectedCount += 1;
      }
    });

    return {
      total: previewItems.length,
      renameTotal,
      renameUpdateCount,
      newTotal,
      newSelectedCount,
      sameTotal,
      flaggedTotal,
      smartActionCount: renameUpdateCount + newSelectedCount,
      replaceSelectedCount,
    };
  }, [previewItems, applyMode]);

  const filteredItems = useMemo(() => {
    return previewItems.filter((item) => {
      if (previewFilter === 'rename') return item.diffKind === 'rename';
      if (previewFilter === 'new') return item.diffKind === 'new';
      if (previewFilter === 'same') return item.diffKind === 'same';
      if (previewFilter === 'flagged') {
        return item.isPublicOrFacility || item.isMultiIp || item.isDuplicateIpInImport;
      }
      return true;
    });
  }, [previewItems, previewFilter]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const content = await readCsvFileText(file);
      setRawText(content);
      setSourceLabel(`CSV 파일: ${file.name}`);
      setApplyMode('smart');
    } catch {
      setErrorMsg('CSV 파일을 읽는 중 오류가 발생했습니다.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadFromPreviousMonth = async () => {
    setPrevLoading(true);
    setErrorMsg('');
    try {
      const res = await gasGet('getAllData', { month: prevMonth });
      const list: TeacherRecord[] = extractTeachersFromResponse(res, prevMonth);
      if (list.length === 0) {
        setErrorMsg(`${prevMonth} 점검 명단 데이터가 비어 있습니다.`);
        return;
      }
      const header = ['IP 주소', '사용자/용도', '기본상태', '메모'].join(',');
      const csvLines = list.map((t) =>
        [
          resolveTeacherIp(t),
          t.name || '',
          t.status === '제외' ? '제외' : '미이행',
          t.status === '제외' ? t.memo || '' : '',
        ].join(',')
      );
      setRawText([header, ...csvLines].join('\n'));
      setSourceLabel(`이전 월(${prevMonth}) 명단`);
      setApplyMode('smart');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `${prevMonth} 데이터를 불러오지 못했습니다.`
      );
    } finally {
      setPrevLoading(false);
    }
  };

  const updateItem = (
    key: string,
    patch: Partial<TeacherImportPreviewItem>
  ) => {
    setPreviewItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  };

  const handleSetAllRenames = (decision: 'update' | 'keep') => {
    setPreviewItems((prev) =>
      prev.map((item) =>
        item.diffKind === 'rename'
          ? { ...item, renameDecision: decision, selected: decision === 'update' }
          : item
      )
    );
  };

  const handleFlaggedAction = (action: 'exclude' | 'uncheck') => {
    setPreviewItems((prev) =>
      prev.map((item) => {
        const flagged =
          item.isPublicOrFacility || item.isMultiIp || item.isDuplicateIpInImport;
        if (!flagged) return item;
        if (action === 'uncheck') {
          return {
            ...item,
            selected: false,
            renameDecision: item.diffKind === 'rename' ? 'keep' : item.renameDecision,
          };
        }
        const autoMemo = item.memo
          ? item.memo
          : item.isPublicOrFacility
            ? '공용/시설'
            : '복수 IP';
        return {
          ...item,
          selected: true,
          defaultStatus: '제외',
          memo: autoMemo,
        };
      })
    );
  };

  const handleToggleAllVisible = (checked: boolean) => {
    const visibleKeySet = new Set(filteredItems.map((i) => i.key));
    setPreviewItems((prev) =>
      prev.map((item) => {
        if (!visibleKeySet.has(item.key)) return item;
        return {
          ...item,
          selected: checked,
          renameDecision:
            item.diffKind === 'rename' ? (checked ? 'update' : 'keep') : item.renameDecision,
        };
      })
    );
  };

  const handleSubmit = async (saveImmediately: boolean) => {
    const stamp = String(Date.now()).slice(-6);

    if (applyMode === 'replace') {
      const selectedRows = previewItems.filter(
        (item) => item.selected || item.diffKind === 'same'
      );
      const replacementRows: TeacherMasterRecord[] = selectedRows.map((item, idx) => ({
        id: item.matchedMasterId || `T${stamp}_${idx}`,
        ipAddress: item.ipAddress.trim(),
        name:
          item.diffKind === 'rename' && item.renameDecision === 'keep' && item.existingName
            ? item.existingName
            : item.name.trim(),
        department: item.department.trim(),
        pcInfo: item.pcInfo.trim() || item.ipAddress.trim(),
        defaultStatus: item.defaultStatus,
        memo: item.memo.trim(),
      }));

      await onApply(
        {
          mode: 'replace',
          renames: [],
          additions: [],
          replacementRows,
        },
        saveImmediately
      );
      return;
    }

    const renames = previewItems
      .filter(
        (item) =>
          item.diffKind === 'rename' &&
          item.selected &&
          item.renameDecision === 'update' &&
          item.matchedMasterId
      )
      .map((item) => ({
        masterId: item.matchedMasterId!,
        newName: item.name.trim(),
        ipAddress: item.ipAddress.trim(),
        defaultStatus: item.defaultStatus,
        memo: item.memo.trim(),
      }));

    const additions: TeacherMasterRecord[] = previewItems
      .filter((item) => item.diffKind === 'new' && item.selected)
      .map((item, idx) => ({
        id: `T${stamp}_${idx}`,
        ipAddress: item.ipAddress.trim(),
        name: item.name.trim(),
        department: item.department.trim(),
        pcInfo: item.pcInfo.trim() || item.ipAddress.trim(),
        defaultStatus: item.defaultStatus,
        memo: item.memo.trim(),
      }));

    await onApply(
      {
        mode: 'smart',
        renames,
        additions,
        replacementRows: [],
      },
      saveImmediately
    );
  };

  const canApply =
    applyMode === 'smart'
      ? stats.smartActionCount > 0
      : stats.replaceSelectedCount > 0;

  const visibleAllSelected =
    filteredItems.length > 0 && filteredItems.every((item) => item.selected);

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/35 p-4 space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
            <FileSpreadsheet className="w-4 h-4 text-[#1D4ED8]" />
            교사망 CSV 업로드 · 비교 미리보기 (Teachers_Master)
          </h3>
          <p className="text-[11px] text-slate-600 mt-0.5">
            <code className="font-mono-tabular">IP 주소,사용자/용도</code> 2열 CSV(UTF-8 · EUC-KR/CP949)를 읽고 기존 명단과 비교해 신규 추가·동일 IP 이름 변경·공용/시설 항목을 구분합니다.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          aria-label="CSV 미리보기 닫기"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={handleFileUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5" />
          CSV 파일 선택
        </button>

        <button
          type="button"
          onClick={downloadTeacherSampleCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-slate-500" />
          샘플 CSV 양식 다운로드
        </button>

        <button
          type="button"
          disabled={prevLoading}
          onClick={handleLoadFromPreviousMonth}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <History className="w-3.5 h-3.5 text-slate-500" />
          {prevLoading ? `${prevMonth} 불러오는 중...` : `이전 월(${prevMonth}) 불러오기`}
        </button>

        {rawText && (
          <button
            type="button"
            onClick={() => {
              setRawText('');
              setSourceLabel('');
              setErrorMsg('');
            }}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 ml-auto cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            내용 비우기
          </button>
        )}
      </div>

      {/* Textarea */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
          <span>
            형식: <strong className="text-slate-700">IP 주소,사용자/용도</strong> (예: <code className="font-mono-tabular">10.65.77.1,조인호</code> · 헤더 자동 건너뜀 · 빈 줄 자동 정리)
          </span>
          <div className="flex items-center gap-2">
            {parsed.headerSkipped && (
              <span className="text-emerald-700 font-medium">헤더 행 자동 건너뜀</span>
            )}
            {sourceLabel && (
              <span className="font-medium text-blue-700 truncate max-w-[220px]">
                {sourceLabel}
              </span>
            )}
          </div>
        </div>
        <textarea
          rows={3}
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            if (!e.target.value) setSourceLabel('');
          }}
          placeholder={
            'IP 주소,사용자/용도\n10.65.77.1,조인호\n10.65.77.10,성적처리실\n10.65.77.11,문서고'
          }
          className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs font-mono-tabular leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
        />
      </div>

      {errorMsg && (
        <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {parsed.skippedLines.length > 0 && (
        <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
          사용자/용도(이름)가 비어 있어 건너뛴 행: {parsed.skippedLines.join(', ')}번째 줄
        </div>
      )}

      {/* Diff Preview & Reconciliation */}
      {previewItems.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {/* Summary Strip + Apply Mode */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 font-mono-tabular">
              <span className="font-semibold text-slate-900">
                분석 결과 {stats.total}건
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className={stats.renameTotal > 0 ? 'font-semibold text-blue-700' : ''}>
                동일 IP 이름 변경 {stats.renameTotal}건
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className={stats.newTotal > 0 ? 'font-semibold text-emerald-700' : ''}>
                신규 추가 {stats.newTotal}건
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>기존 동일 {stats.sameTotal}건</span>
              {stats.flaggedTotal > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="font-semibold text-amber-700">
                    공용·시설·복수IP {stats.flaggedTotal}건
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 text-[11px] shrink-0">
              <button
                type="button"
                onClick={() => setApplyMode('smart')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  applyMode === 'smart'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                비교 반영 (변경 {stats.renameUpdateCount} · 신규 {stats.newSelectedCount})
              </button>
              <button
                type="button"
                onClick={() => setApplyMode('replace')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  applyMode === 'replace'
                    ? 'bg-white text-rose-700 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                전체 덮어쓰기 ({stats.replaceSelectedCount}건)
              </button>
            </div>
          </div>

          {/* Filter Tabs + Quick Batch Helpers */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 text-[11px] overflow-x-auto">
              {(
                [
                  { id: 'all', label: '전체', count: stats.total },
                  { id: 'rename', label: '이름 변경', count: stats.renameTotal },
                  { id: 'new', label: '신규', count: stats.newTotal },
                  { id: 'flagged', label: '공용·시설·복수IP', count: stats.flaggedTotal },
                  { id: 'same', label: '기존 동일', count: stats.sameTotal },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewFilter(tab.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    previewFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono-tabular text-[10px] opacity-75">
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {stats.renameTotal > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => handleSetAllRenames('update')}
                    className="rounded-md border border-blue-200 bg-white px-2.5 py-1 font-medium text-blue-800 hover:bg-blue-50 cursor-pointer whitespace-nowrap"
                  >
                    변경 후보 전체 갱신
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAllRenames('keep')}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    전체 기존 유지
                  </button>
                </>
              )}
              {stats.flaggedTotal > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => handleFlaggedAction('exclude')}
                    className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100/70 cursor-pointer whitespace-nowrap"
                  >
                    공용·시설 일괄 제외 지정
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFlaggedAction('uncheck')}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    공용·시설 체크 해제
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Desktop Preview Table */}
          <div className="hidden md:block rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="max-h-60 overflow-y-auto overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[660px]">
                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th className="w-10 px-2.5 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={visibleAllSelected}
                        onChange={(e) => handleToggleAllVisible(e.target.checked)}
                        aria-label="표시된 미리보기 항목 전체 선택"
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#1D4ED8] cursor-pointer"
                      />
                    </th>
                    <th className="w-32 px-2.5 py-2">IP 주소</th>
                    <th className="px-2.5 py-2">사용자 / 용도 · 비교 결과</th>
                    <th className="w-24 px-2.5 py-2">기본상태</th>
                    <th className="w-40 px-2.5 py-2">메모</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        선택한 필터에 해당하는 항목이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const isRename = item.diffKind === 'rename';
                      const isNew = item.diffKind === 'new';
                      const isSame = item.diffKind === 'same';
                      const isFlagged =
                        item.isPublicOrFacility || item.isMultiIp || item.isDuplicateIpInImport;

                      return (
                        <tr
                          key={item.key}
                          className={
                            isRename
                              ? 'bg-blue-50/35'
                              : isFlagged && item.selected
                                ? 'bg-amber-50/35'
                                : isSame
                                  ? 'bg-slate-50/40 text-slate-500'
                                  : 'hover:bg-slate-50/70'
                          }
                        >
                          <td className="px-2.5 py-1.5 text-center">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                updateItem(item.key, {
                                  selected: checked,
                                  renameDecision: isRename
                                    ? checked
                                      ? 'update'
                                      : 'keep'
                                    : item.renameDecision,
                                });
                              }}
                              aria-label={`${item.name} 반영 선택`}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-[#1D4ED8] cursor-pointer"
                            />
                          </td>

                          <td className="px-2.5 py-1.5 font-mono-tabular font-semibold text-slate-800 whitespace-nowrap">
                            {item.ipAddress || <span className="text-slate-400 font-normal">미지정</span>}
                          </td>

                          <td className="px-2.5 py-1.5">
                            {isRename ? (
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-slate-400 line-through">
                                      {item.existingName}
                                    </span>
                                    <ArrowRight className="w-3 h-3 text-blue-600 shrink-0" />
                                    <span className="font-semibold text-blue-800">
                                      {item.name}
                                    </span>
                                    <span className="text-[11px] font-medium text-blue-700">
                                      · 동일 IP 이름 변경
                                    </span>
                                  </div>
                                  {isFlagged && (
                                    <div className="text-[11px] text-amber-700 mt-0.5">
                                      {item.isPublicOrFacility && '공용·시설 항목 추정'}
                                      {item.isPublicOrFacility && item.isMultiIp && ' · '}
                                      {item.isMultiIp && `복수 IP (${item.multiIpCount}건)`}
                                    </div>
                                  )}
                                </div>

                                <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateItem(item.key, {
                                        renameDecision: 'update',
                                        selected: true,
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded font-medium cursor-pointer whitespace-nowrap ${
                                      item.renameDecision === 'update'
                                        ? 'bg-[#1D4ED8] text-white'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    이름 갱신
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateItem(item.key, {
                                        renameDecision: 'keep',
                                        selected: false,
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded font-medium cursor-pointer whitespace-nowrap ${
                                      item.renameDecision === 'keep'
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    기존 유지
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`font-semibold ${
                                    isSame ? 'text-slate-500' : 'text-slate-900'
                                  }`}
                                >
                                  {item.name}
                                </span>
                                <span
                                  className={`text-[11px] font-medium ${
                                    isNew ? 'text-emerald-700' : 'text-slate-400'
                                  }`}
                                >
                                  · {isNew ? '신규 추가' : '기존 동일'}
                                </span>
                                {item.isPublicOrFacility && (
                                  <span className="text-[11px] font-medium text-amber-700">
                                    · 공용/시설 추정
                                  </span>
                                )}
                                {item.isMultiIp && (
                                  <span className="text-[11px] font-medium text-amber-700">
                                    · 복수 IP ({item.multiIpCount}건)
                                  </span>
                                )}
                                {item.isDuplicateIpInImport && (
                                  <span className="text-[11px] font-medium text-rose-700">
                                    · 파일 내 중복 IP
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-2.5 py-1.5">
                            <select
                              value={item.defaultStatus}
                              disabled={isSame && applyMode === 'smart'}
                              onChange={(e) => {
                                const nextStatus = e.target.value as TeacherCheckStatus;
                                const nextMemo =
                                  nextStatus === '제외' && !item.memo
                                    ? item.isPublicOrFacility
                                      ? '공용/시설'
                                      : item.isMultiIp
                                        ? '복수 IP'
                                        : ''
                                    : item.memo;
                                updateItem(item.key, {
                                  defaultStatus: nextStatus,
                                  memo: nextMemo,
                                });
                              }}
                              aria-label={`${item.name} 기본상태`}
                              className={`w-full rounded border px-1.5 py-1 text-[11px] font-semibold focus:border-blue-500 focus:outline-none cursor-pointer disabled:opacity-40 ${
                                item.defaultStatus === '제외'
                                  ? 'border-slate-300 bg-slate-100 text-slate-700'
                                  : 'border-slate-200 bg-white text-slate-800'
                              }`}
                            >
                              <option value="미이행">미이행</option>
                              <option value="제외">제외</option>
                            </select>
                          </td>

                          <td className="px-2.5 py-1.5">
                            <input
                              type="text"
                              value={item.memo}
                              disabled={isSame && applyMode === 'smart'}
                              onChange={(e) =>
                                updateItem(item.key, { memo: e.target.value })
                              }
                              placeholder="메모 (예: 공용/시설)"
                              aria-label={`${item.name} 메모`}
                              className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 placeholder:text-slate-300 focus:border-blue-500 focus:outline-none disabled:opacity-40"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile/Tablet Stacked Preview Cards */}
          <div className="md:hidden rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {filteredItems.map((item) => {
              const isRename = item.diffKind === 'rename';
              const isNew = item.diffKind === 'new';
              const isSame = item.diffKind === 'same';
              return (
                <div
                  key={item.key}
                  className={`p-3 space-y-2 text-xs ${
                    isRename ? 'bg-blue-50/35' : isSame ? 'bg-slate-50/50' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) =>
                          updateItem(item.key, {
                            selected: e.target.checked,
                            renameDecision: isRename
                              ? e.target.checked
                                ? 'update'
                                : 'keep'
                              : item.renameDecision,
                          })
                        }
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                      />
                      <div>
                        <div className="font-mono-tabular font-semibold text-slate-800">
                          {item.ipAddress || 'IP 미지정'}
                        </div>
                        {isRename ? (
                          <div className="flex items-center gap-1 flex-wrap mt-0.5">
                            <span className="line-through text-slate-400">
                              {item.existingName}
                            </span>
                            <ArrowRight className="w-3 h-3 text-blue-600" />
                            <span className="font-semibold text-blue-800">
                              {item.name}
                            </span>
                          </div>
                        ) : (
                          <div className="font-semibold text-slate-900 mt-0.5">
                            {item.name}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {isRename ? '동일 IP 이름 변경' : isNew ? '신규 추가' : '기존 동일'}
                          {item.isPublicOrFacility ? ' · 공용/시설 추정' : ''}
                          {item.isMultiIp ? ` · 복수 IP (${item.multiIpCount}건)` : ''}
                        </div>
                      </div>
                    </label>

                    <select
                      value={item.defaultStatus}
                      onChange={(e) =>
                        updateItem(item.key, {
                          defaultStatus: e.target.value as TeacherCheckStatus,
                        })
                      }
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      <option value="미이행">미이행</option>
                      <option value="제외">제외</option>
                    </select>
                  </div>

                  {isRename && (
                    <div className="flex items-center gap-1.5 pl-6">
                      <button
                        type="button"
                        onClick={() =>
                          updateItem(item.key, {
                            renameDecision: 'update',
                            selected: true,
                          })
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                          item.renameDecision === 'update'
                            ? 'bg-[#1D4ED8] text-white'
                            : 'border border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        이름 갱신
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateItem(item.key, {
                            renameDecision: 'keep',
                            selected: false,
                          })
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                          item.renameDecision === 'keep'
                            ? 'bg-slate-800 text-white'
                            : 'border border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        기존 유지
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Apply Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-600">
              {applyMode === 'smart'
                ? `반영 예정: 이름 변경 ${stats.renameUpdateCount}건 · 신규 추가 ${stats.newSelectedCount}건`
                : `선택한 ${stats.replaceSelectedCount}건으로 교사망 마스터 전체를 교체합니다.`}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving || !canApply}
                onClick={() => handleSubmit(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                마스터에 반영
              </button>
              <button
                type="button"
                disabled={saving || !canApply}
                onClick={() => handleSubmit(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? '저장 중...' : '반영 후 Teachers_Master 저장'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Tab 2: Student CSV Upload & Live Summary Panel (StudentZones_Master)      */
/* -------------------------------------------------------------------------- */

interface StudentBulkImportPanelProps {
  quarter: string;
  existingCount: number;
  uploadedCsv?: UploadedCsvPayload | null;
  saving: boolean;
  onClose: () => void;
  onApply: (
    rows: StudentZoneMasterRecord[],
    mode: ImportMergeMode,
    saveImmediately: boolean,
    alsoResetCurrentQuarter: boolean
  ) => Promise<void>;
}

export const StudentBulkImportPanel: React.FC<StudentBulkImportPanelProps> = ({
  quarter,
  existingCount,
  uploadedCsv,
  saving,
  onClose,
  onApply,
}) => {
  const [rawText, setRawText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [prevLoading, setPrevLoading] = useState(false);
  const [textErrorMsg, setTextErrorMsg] = useState('');
  const [mergeMode, setMergeMode] = useState<ImportMergeMode>('append');
  const [resetCurrentQuarter, setResetCurrentQuarter] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const prevQuarter = useMemo(() => getPreviousQuarter(quarter), [quarter]);
  const parsedText = useMemo(() => parseStudentImportText(rawText), [rawText]);
  const [previewRows, setPreviewRows] = useState<StudentZoneMasterRecord[]>([]);

  useEffect(() => {
    if (!uploadedCsv) return;
    setRawText(uploadedCsv.text);
    setSourceLabel(`CSV 파일: ${uploadedCsv.fileName}`);
    setTextErrorMsg('');
  }, [uploadedCsv]);

  useEffect(() => {
    setPreviewRows(parsedText.rows);
  }, [parsedText.rows]);

  const staffSummary = useMemo(
    () => summarizeStudentImportByStaff(previewRows),
    [previewRows]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTextErrorMsg('');
    try {
      const content = await readCsvFileText(file);
      setRawText(content);
      setSourceLabel(`CSV 파일: ${file.name}`);
    } catch {
      setTextErrorMsg('CSV 파일을 읽는 중 오류가 발생했습니다.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadFromPreviousQuarter = async () => {
    setPrevLoading(true);
    setTextErrorMsg('');
    try {
      const res = await gasGet('getAllData', { quarter: prevQuarter });
      const list: StudentZoneRecord[] = extractZonesFromResponse(res, prevQuarter);
      if (list.length === 0) {
        setTextErrorMsg(`${prevQuarter} 학생망 구역 데이터가 비어 있습니다.`);
        return;
      }
      const header = ['담당 실무사', '실습실명', 'PC 수'].join(',');
      const csvLines = list.map((z) =>
        [z.assignee || '', z.name || '', String(z.totalCount || 0)].join(',')
      );
      setRawText([header, ...csvLines].join('\n'));
      setSourceLabel(`이전 분기(${prevQuarter}) 구역표`);
      setMergeMode('replace');
      setResetCurrentQuarter(true);
    } catch (err) {
      setTextErrorMsg(
        err instanceof Error
          ? err.message
          : `${prevQuarter} 데이터를 불러오지 못했습니다.`
      );
    } finally {
      setPrevLoading(false);
    }
  };

  const handleEditPreviewRow = (
    id: string,
    patch: Partial<StudentZoneMasterRecord>
  ) => {
    setPreviewRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const handleRemovePreviewRow = (id: string) => {
    setPreviewRows((prev) => prev.filter((row) => row.id !== id));
  };

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/35 p-4 space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
            <FileSpreadsheet className="w-4 h-4 text-[#1D4ED8]" />
            학생망 CSV 업로드 · 실무사별 집계 미리보기 (StudentZones_Master)
          </h3>
          <p className="text-[11px] text-slate-600 mt-0.5">
            <code className="font-mono-tabular">담당 실무사,실습실명,PC 수</code> 3열 CSV(UTF-8 · EUC-KR/CP949)를 읽고 실무사별 구역 수와 전체 PC 수 합계를 실시간 계산합니다.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          aria-label="CSV 미리보기 닫기"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={handleFileUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5" />
          CSV 파일 선택
        </button>

        <button
          type="button"
          onClick={downloadStudentSampleCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-slate-500" />
          샘플 CSV 양식 다운로드
        </button>

        <button
          type="button"
          disabled={prevLoading}
          onClick={handleLoadFromPreviousQuarter}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <History className="w-3.5 h-3.5 text-slate-500" />
          {prevLoading ? `${prevQuarter} 불러오는 중...` : `이전 분기(${prevQuarter}) 불러오기`}
        </button>

        {rawText && (
          <button
            type="button"
            onClick={() => {
              setRawText('');
              setSourceLabel('');
              setTextErrorMsg('');
              setResetCurrentQuarter(false);
            }}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 ml-auto cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            내용 비우기
          </button>
        )}
      </div>

      {/* Textarea */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
          <span>
            형식: <strong className="text-slate-700">담당 실무사,실습실명,PC 수</strong> (예: <code className="font-mono-tabular">김선자,도제반(2-9),20</code> · 헤더 자동 건너뜀)
          </span>
          <div className="flex items-center gap-2">
            {parsedText.headerSkipped && (
              <span className="text-emerald-700 font-medium">헤더 행 자동 건너뜀</span>
            )}
            {sourceLabel && (
              <span className="font-medium text-blue-700 truncate max-w-[240px]">
                {sourceLabel}
              </span>
            )}
          </div>
        </div>
        <textarea
          rows={3}
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            if (!e.target.value) setSourceLabel('');
          }}
          placeholder={'담당 실무사,실습실명,PC 수\n김선자,도제반(2-9),20\n김선자,3실습실,35\n김수지,4학년 교실(1~6반),36'}
          className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs font-mono-tabular leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
        />
      </div>

      {textErrorMsg && (
        <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{textErrorMsg}</span>
        </div>
      )}

      {parsedText.skippedLines.length > 0 && (
        <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
          실무사·실습실명 또는 PC 수(1 이상 숫자)가 올바르지 않아 건너뛴 행:{' '}
          {parsedText.skippedLines.join(', ')}번째 줄
        </div>
      )}

      {/* Live Per-Staff Summary & Editable Preview */}
      {previewRows.length > 0 && (
        <div className="space-y-3 pt-1">
          {/* Live Per-Staff Summary Grid */}
          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900">
                실무사별 구역 수 · PC 수 실시간 합계 ({staffSummary.byStaff.length}명)
              </span>
              <span className="font-mono-tabular font-semibold text-[#1D4ED8]">
                총 {staffSummary.totalZones}개 구역 · 전체 합계 {staffSummary.totalPcs}대
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {staffSummary.byStaff.map((s) => (
                <div
                  key={s.assignee}
                  className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50/80 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-semibold text-slate-800 truncate">
                    {s.assignee}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-600 shrink-0 ml-2">
                    {s.zoneCount}구역 ·{' '}
                    <strong className="text-slate-900">{s.totalCount}대</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Merge Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-800">
              업로드 미리보기 (담당 실무사 · 실습실명 · PC 수 즉시 수정 가능)
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 text-[11px]">
              <button
                type="button"
                onClick={() => setMergeMode('append')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mergeMode === 'append'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                기존 구역에 추가 ({existingCount} + {previewRows.length})
              </button>
              <button
                type="button"
                onClick={() => setMergeMode('replace')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mergeMode === 'replace'
                    ? 'bg-white text-rose-700 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                기존 구역표 덮어쓰기 ({previewRows.length}곳)
              </button>
            </div>
          </div>

          {/* Desktop Editable Preview Table */}
          <div className="hidden md:block rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="max-h-52 overflow-y-auto overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[520px]">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th className="w-10 px-2.5 py-1.5 text-center">#</th>
                    <th className="w-32 px-2.5 py-1.5">담당 실무사</th>
                    <th className="px-2.5 py-1.5">실습실명</th>
                    <th className="w-28 px-2.5 py-1.5 text-right">PC 수</th>
                    <th className="w-12 px-2 py-1.5 text-center">제외</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((z, idx) => (
                    <tr key={z.id} className="hover:bg-slate-50/70">
                      <td className="px-2.5 py-1.5 text-center font-mono-tabular text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="text"
                          value={z.assignee}
                          onChange={(e) =>
                            handleEditPreviewRow(z.id, { assignee: e.target.value })
                          }
                          aria-label="미리보기 담당 실무사"
                          className="w-full rounded border border-transparent hover:border-slate-200 focus:border-blue-500 bg-transparent focus:bg-white px-2 py-1 font-medium text-slate-800 focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="text"
                          value={z.name}
                          onChange={(e) =>
                            handleEditPreviewRow(z.id, { name: e.target.value })
                          }
                          aria-label="미리보기 실습실명"
                          className="w-full rounded border border-transparent hover:border-slate-200 focus:border-blue-500 bg-transparent focus:bg-white px-2 py-1 font-semibold text-slate-900 focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1">
                        <div className="flex items-center justify-end gap-1">
                          <input
                            type="number"
                            min={1}
                            value={z.totalCount}
                            onChange={(e) =>
                              handleEditPreviewRow(z.id, {
                                totalCount: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            aria-label={`${z.name} PC 수`}
                            className="w-20 rounded border border-slate-200 bg-white px-2 py-1 text-right font-mono-tabular font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-400">대</span>
                        </div>
                      </td>
                      <td className="px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemovePreviewRow(z.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          aria-label={`${z.name} 제외`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile/Tablet Preview Cards */}
          <div className="md:hidden rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 max-h-56 overflow-y-auto">
            {previewRows.map((z) => (
              <div key={z.id} className="p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={z.assignee}
                    onChange={(e) =>
                      handleEditPreviewRow(z.id, { assignee: e.target.value })
                    }
                    className="w-28 rounded border border-slate-200 px-2 py-1 font-medium text-slate-800"
                    aria-label="담당 실무사"
                  />
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={z.totalCount}
                      onChange={(e) =>
                        handleEditPreviewRow(z.id, {
                          totalCount: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-16 rounded border border-slate-200 px-2 py-1 text-right font-mono-tabular font-semibold text-slate-900"
                      aria-label="PC 수"
                    />
                    <span className="text-slate-400">대</span>
                    <button
                      type="button"
                      onClick={() => handleRemovePreviewRow(z.id)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      aria-label={`${z.name} 제외`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={z.name}
                  onChange={(e) =>
                    handleEditPreviewRow(z.id, { name: e.target.value })
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 font-semibold text-slate-900"
                  aria-label="실습실명"
                />
              </div>
            ))}
          </div>

          {/* Footer Apply Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={resetCurrentQuarter}
                onChange={(e) => setResetCurrentQuarter(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#1D4ED8]"
              />
              <span>
                저장 시 이번 분기(
                <strong className="font-mono-tabular">{quarter}</strong>) 점검표도 완료 0대로 초기화
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  onApply(
                    previewRows.map(({ id, assignee, name, building, totalCount }) => ({
                      id,
                      assignee: assignee.trim() || '미배정',
                      name: name.trim(),
                      building: building?.trim() || '',
                      totalCount: Math.max(0, Number(totalCount) || 0),
                    })),
                    mergeMode,
                    false,
                    false
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                마스터에 반영
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  onApply(
                    previewRows.map(({ id, assignee, name, building, totalCount }) => ({
                      id,
                      assignee: assignee.trim() || '미배정',
                      name: name.trim(),
                      building: building?.trim() || '',
                      totalCount: Math.max(0, Number(totalCount) || 0),
                    })),
                    mergeMode,
                    true,
                    resetCurrentQuarter
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? '저장 중...' : '반영 후 StudentZones_Master 저장'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
