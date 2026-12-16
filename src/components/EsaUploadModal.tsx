import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { TeacherCheckStatus } from '../types/boan';
import type {
  EsaExcelParseResult,
  EsaJudgment,
  EsaParsedMatchedItem,
} from '../utils/esaExcelParser';

export interface EsaApplyBatchItem {
  id: string;
  teacherId: string;
  ip: string;
  ipAddress: string;
  pcInfo: string;
  name: string;
  teacherName: string;
  status: TeacherCheckStatus;
  memo: string;
  score: number | null;
}

interface EsaUploadModalProps {
  open: boolean;
  month: string;
  result: EsaExcelParseResult | null;
  parsing: boolean;
  parseError: string;
  applying: boolean;
  onSelectAnotherFile: (file: File) => void;
  onClose: () => void;
  onApply: (items: EsaApplyBatchItem[]) => Promise<void>;
}

type PreviewTab = 'all' | '이행완료' | '점수미달' | '미점검' | 'unmatched';

function getStatusBadgeStyle(status: TeacherCheckStatus | EsaJudgment): string {
  switch (status) {
    case '이행완료':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case '점수미달':
      return 'border-violet-300 bg-violet-50 text-violet-700';
    case '미점검':
    case '미이행':
      return 'border-rose-300 bg-rose-50 text-rose-700';
    case '확인요청':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case '제외':
      return 'border-slate-200 bg-slate-100 text-slate-600';
  }
}

export const EsaUploadModal: React.FC<EsaUploadModalProps> = ({
  open,
  month,
  result,
  parsing,
  parseError,
  applying,
  onSelectAnotherFile,
  onClose,
  onApply,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<PreviewTab>('all');
  const [onlyChanged, setOnlyChanged] = useState<boolean>(false);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<Set<string>>(new Set());
  const [submitError, setSubmitError] = useState<string>('');

  useEffect(() => {
    if (!result) {
      setSelectedTeacherIds(new Set());
      setSubmitError('');
      return;
    }
    // Pre-select only matched teachers eligible for update (protected excluded / completed rows stay unchecked)
    const initialSelected = new Set<string>();
    result.matched.forEach((item) => {
      if (item.defaultSelected) {
        initialSelected.add(item.teacher.id);
      }
    });
    setSelectedTeacherIds(initialSelected);
    setActiveTab('all');
    setOnlyChanged(false);
    setSubmitError('');
  }, [result]);

  const visibleMatched = useMemo<EsaParsedMatchedItem[]>(() => {
    if (!result || activeTab === 'unmatched') return [];
    return result.matched.filter((item) => {
      if (activeTab !== 'all' && item.judgment !== activeTab) return false;
      if (
        onlyChanged &&
        item.rowCategory !== 'apply' &&
        !selectedTeacherIds.has(item.teacher.id)
      ) {
        return false;
      }
      return true;
    });
  }, [result, activeTab, onlyChanged, selectedTeacherIds]);

  const selectedItemsToApply = useMemo<EsaApplyBatchItem[]>(() => {
    if (!result) return [];
    return result.matched
      .filter((item) => selectedTeacherIds.has(item.teacher.id))
      .map((item) => ({
        id: item.teacher.id,
        teacherId: item.teacher.id,
        ip: item.teacher.ipAddress || item.excelIp || '',
        ipAddress: item.teacher.ipAddress || item.excelIp || '',
        pcInfo: item.teacher.pcInfo || item.teacher.ipAddress || item.excelIp || '',
        name: item.teacher.name,
        teacherName: item.teacher.name,
        status: item.nextStatus,
        memo: item.nextMemo,
        score: item.score,
      }));
  }, [result, selectedTeacherIds]);

  const visibleSelectableIds = useMemo(
    () =>
      visibleMatched
        .filter((item) => item.rowCategory === 'apply')
        .map((item) => item.teacher.id),
    [visibleMatched]
  );

  const allVisibleChecked =
    visibleSelectableIds.length > 0 &&
    visibleSelectableIds.every((id) => selectedTeacherIds.has(id));

  if (!open) return null;

  const handleToggleTeacher = (id: string) => {
    setSelectedTeacherIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleAllVisible = () => {
    setSelectedTeacherIds((prev) => {
      const next = new Set(prev);
      if (allVisibleChecked) {
        visibleSelectableIds.forEach((id) => next.delete(id));
      } else {
        visibleSelectableIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onSelectAnotherFile(file);
    }
  };

  const handleExecuteApply = async () => {
    if (selectedItemsToApply.length === 0 || applying) return;
    setSubmitError('');
    try {
      await onApply(selectedItemsToApply);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : '일괄 반영 중 오류가 발생했습니다.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="esa-upload-modal-title"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 bg-slate-50/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="esa-upload-modal-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 truncate"
              >
                내PC지키미 결과 업로드 미리보기 ({month})
              </h2>
              {result && (
                <p className="text-xs font-medium text-slate-500 truncate num-tabular">
                  {result.fileName} · 시트 [{result.sheetName}] · 유선망 {result.totalRows}행 파싱
                  {result.detailColumnHeaders.length > 0
                    ? ` · 세부 점검 항목 ${result.detailColumnHeaders.length}개`
                    : ''}
                  {result.wirelessExcludedCount > 0
                    ? ` · 무선망 접속(10.248.x.x) ${result.wirelessExcludedCount}건 자동 제외됨`
                    : ''}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing || applying}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileUp className="w-3.5 h-3.5 text-[#2563EB]" />
              다른 파일 선택
            </button>
            <button
              type="button"
              disabled={applying}
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer disabled:opacity-50"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {parsing ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 className="w-7 h-7 text-[#2563EB] animate-spin" />
              <p className="text-sm font-bold">엑셀 파일을 분석하고 교사망 명단과 매칭하는 중입니다...</p>
            </div>
          ) : parseError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 space-y-2">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                엑셀 파일을 파싱할 수 없습니다
              </div>
              <p className="text-xs sm:text-sm text-rose-700">{parseError}</p>
            </div>
          ) : result ? (
            <>
              {/* 4 Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setActiveTab((prev) => (prev === '이행완료' ? 'all' : '이행완료'))
                  }
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    activeTab === '이행완료'
                      ? 'border-2 border-[#059669] bg-emerald-50 shadow-2xs'
                      : 'border-emerald-200/90 bg-emerald-50/45 hover:bg-emerald-50/80'
                  }`}
                >
                  <div className="text-xs font-bold text-emerald-900">이행완료 (100점)</div>
                  <div className="mt-1 flex items-baseline gap-1 num-tabular">
                    <span className="text-2xl font-extrabold text-[#059669]">
                      {result.counts.completed}
                    </span>
                    <span className="text-xs font-bold text-emerald-700">명</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActiveTab((prev) => (prev === '점수미달' ? 'all' : '점수미달'))
                  }
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    activeTab === '점수미달'
                      ? 'border-2 border-violet-500 bg-violet-50 shadow-2xs'
                      : 'border-violet-300/90 bg-violet-50/55 hover:bg-violet-50/90'
                  }`}
                >
                  <div className="text-xs font-bold text-violet-900">점수미달 (100점 미만)</div>
                  <div className="mt-1 flex items-baseline gap-1 num-tabular">
                    <span className="text-2xl font-extrabold text-violet-600">
                      {result.counts.underScore}
                    </span>
                    <span className="text-xs font-bold text-violet-700">명</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActiveTab((prev) => (prev === '미점검' ? 'all' : '미점검'))
                  }
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    activeTab === '미점검'
                      ? 'border-2 border-rose-500 bg-rose-50 shadow-2xs'
                      : 'border-rose-300/90 bg-rose-50/45 hover:bg-rose-50/85'
                  }`}
                >
                  <div className="text-xs font-bold text-rose-900">미점검 (미이행)</div>
                  <div className="mt-1 flex items-baseline gap-1 num-tabular">
                    <span className="text-2xl font-extrabold text-rose-600">
                      {result.counts.unchecked}
                    </span>
                    <span className="text-xs font-bold text-rose-700">명</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActiveTab((prev) => (prev === 'unmatched' ? 'all' : 'unmatched'))
                  }
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    activeTab === 'unmatched'
                      ? 'border-2 border-slate-600 bg-slate-100 shadow-2xs'
                      : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/80'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-700">미매칭 (공용PC 등)</div>
                  <div className="mt-1 flex items-baseline gap-1 num-tabular">
                    <span className="text-2xl font-extrabold text-slate-800">
                      {result.counts.unmatched}
                    </span>
                    <span className="text-xs font-bold text-slate-500">건</span>
                  </div>
                </button>
              </div>

              {/* Protection & Classification Summary Strip */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/85 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs num-tabular">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-bold text-[#1D4ED8]">
                    신규 반영 대상
                    <strong className="font-extrabold">{result.counts.toApply}명</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 font-bold text-slate-700">
                    제외 유지
                    <strong className="font-extrabold">{result.counts.excludedKeep}명</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-bold text-indigo-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    기존 완료 유지
                    <strong className="font-extrabold">{result.counts.completedKeep}명</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-600">
                    변경 없음
                    <strong className="font-extrabold">{result.counts.unchanged}명</strong>
                  </span>
                </div>

                {activeTab !== 'unmatched' && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={onlyChanged}
                    onClick={() => setOnlyChanged((prev) => !prev)}
                    className={`inline-flex items-center gap-2 h-8 px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer select-none num-tabular ${
                      onlyChanged
                        ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-2xs'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${
                        onlyChanged ? 'bg-white' : 'bg-slate-400'
                      }`}
                    />
                    반영 예정 인원만 보기 ({selectedItemsToApply.length}명)
                  </button>
                )}
              </div>

              {/* Filter Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                  {(
                    [
                      { id: 'all', label: `매칭 전체 (${result.matched.length})` },
                      { id: '이행완료', label: `이행완료 (${result.counts.completed})` },
                      { id: '점수미달', label: `점수미달 (${result.counts.underScore})` },
                      { id: '미점검', label: `미점검 (${result.counts.unchecked})` },
                      { id: 'unmatched', label: `미매칭 (${result.counts.unmatched})` },
                    ] as Array<{ id: PreviewTab; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`h-7 px-2.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer num-tabular ${
                        activeTab === tab.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {result.counts.protectedCount > 0 && (
                  <p className="text-[11px] font-medium text-slate-500">
                    제외·기존 완료 보호 인원은 기본 해제되며, 필요 시 체크해 수동 덮어쓰기 가능
                  </p>
                )}
              </div>

              {/* Submit Error Alert */}
              {submitError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Preview Table */}
              {activeTab === 'unmatched' ? (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                        <tr>
                          <th className="px-3 py-2 w-14">행</th>
                          <th className="px-3 py-2">IP 주소</th>
                          <th className="px-3 py-2">컴퓨터 이름</th>
                          <th className="px-3 py-2">사용자 이름</th>
                          <th className="px-3 py-2 w-20 text-right">점수</th>
                          <th className="px-3 py-2 w-20">판정</th>
                          <th className="px-3 py-2">미매칭 사유</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {result.unmatched.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="px-4 py-10 text-center text-slate-500 font-medium"
                            >
                              미매칭 항목이 없습니다. 모든 행이 교사망 명단과 매칭되었습니다.
                            </td>
                          </tr>
                        ) : (
                          result.unmatched.map((u) => (
                            <tr key={`${u.rowIndex}-${u.excelIp}-${u.excelComputerName}`} className="bg-white hover:bg-slate-50">
                              <td className="px-3 py-2 num-tabular text-slate-400">#{u.rowIndex}</td>
                              <td className="px-3 py-2 num-tabular font-semibold text-slate-700">
                                {u.excelIp || '—'}
                              </td>
                              <td className="px-3 py-2 font-medium text-slate-800">
                                {u.excelComputerName || '—'}
                              </td>
                              <td className="px-3 py-2 font-medium text-slate-800">
                                {u.excelUserName || '—'}
                              </td>
                              <td className="px-3 py-2 text-right num-tabular font-bold text-slate-700">
                                {u.score !== null ? `${u.score}점` : '—'}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-bold ${getStatusBadgeStyle(
                                    u.judgment
                                  )}`}
                                >
                                  {u.judgment}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-slate-500">{u.reason}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                        <tr>
                          <th className="w-10 px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={allVisibleChecked}
                              onChange={handleToggleAllVisible}
                              aria-label="표시된 대상 전체 선택"
                              className="h-4 w-4 rounded border-slate-400 text-[#2563EB] cursor-pointer"
                            />
                          </th>
                          <th className="px-2.5 py-2 whitespace-nowrap">교사망 성명 · IP</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">매칭 기준 (엑셀)</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">점수</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">상태 변경</th>
                          <th className="px-2.5 py-2">자동 기록 메모 (취약 항목)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleMatched.length === 0 ? (
                          <tr>
                            <td
                              colSpan={6}
                              className="px-4 py-10 text-center text-slate-500 font-medium"
                            >
                              선택한 조건에 해당하는 매칭 대상자가 없습니다.
                            </td>
                          </tr>
                        ) : (
                          visibleMatched.map((item) => {
                            const checked = selectedTeacherIds.has(item.teacher.id);
                            const isProtected = item.protectionType !== null;
                            const isUnchanged = item.rowCategory === 'unchanged';
                            const displayedMemo =
                              isProtected && !checked
                                ? (item.teacher.memo || '').trim()
                                : item.nextMemo;
                            return (
                              <tr
                                key={item.teacher.id}
                                className={`transition-colors ${
                                  checked
                                    ? 'bg-blue-50/40 hover:bg-blue-50/75'
                                    : isProtected || isUnchanged
                                      ? 'bg-slate-50/85 opacity-75 hover:opacity-100'
                                      : 'bg-white hover:bg-slate-50'
                                }`}
                              >
                                <td className="px-3 py-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleTeacher(item.teacher.id)}
                                    aria-label={`${item.teacher.name} 반영 선택`}
                                    className="h-4 w-4 rounded border-slate-400 text-[#2563EB] cursor-pointer"
                                  />
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap">
                                  <div className="font-extrabold text-slate-900">
                                    {item.teacher.name}
                                    {item.teacher.department && (
                                      <span className="ml-1.5 text-[11px] font-medium text-slate-400">
                                        {item.teacher.department}
                                      </span>
                                    )}
                                  </div>
                                  <div className="num-tabular text-[11px] text-slate-500">
                                    {item.teacher.ipAddress || item.teacher.pcInfo || 'IP 미등록'}
                                  </div>
                                </td>
                                <td className="px-2.5 py-2">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${
                                        item.matchMethod === 'ip'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-blue-100 text-blue-800'
                                      }`}
                                    >
                                      {item.matchMethod === 'ip' ? 'IP 일치' : '이름 매칭'}
                                    </span>
                                    <span className="num-tabular text-[11px] font-semibold text-slate-700 truncate max-w-[160px]">
                                      {item.excelUserName || item.excelComputerName || item.excelIp}
                                    </span>
                                  </div>
                                  {item.excelIp && (
                                    <div className="num-tabular text-[10px] text-slate-400 mt-0.5">
                                      엑셀 IP: {item.excelIp}
                                    </div>
                                  )}
                                </td>
                                <td className="px-2.5 py-2 text-right whitespace-nowrap num-tabular font-extrabold">
                                  {item.score !== null ? (
                                    <span
                                      className={
                                        item.score >= 100
                                          ? 'text-emerald-700'
                                          : 'text-violet-600'
                                      }
                                    >
                                      {item.score}점
                                    </span>
                                  ) : (
                                    <span className="text-rose-500 font-bold">미점검</span>
                                  )}
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap">
                                  {item.rowCategory === 'excluded_keep' && !checked ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <span
                                        className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-bold ${getStatusBadgeStyle(
                                          item.teacher.status
                                        )}`}
                                      >
                                        {item.teacher.status}
                                      </span>
                                      <span className="inline-flex items-center rounded border border-slate-300 bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                        제외 유지
                                      </span>
                                    </div>
                                  ) : item.rowCategory === 'completed_keep' && !checked ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <span
                                        className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-bold ${getStatusBadgeStyle(
                                          item.teacher.status
                                        )}`}
                                      >
                                        {item.teacher.status}
                                      </span>
                                      <span className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                        <ShieldCheck className="w-3 h-3 shrink-0" />
                                        기존 완료 유지
                                      </span>
                                    </div>
                                  ) : item.rowCategory === 'unchanged' && !checked ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <span
                                        className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-bold ${getStatusBadgeStyle(
                                          item.nextStatus
                                        )}`}
                                      >
                                        {item.nextStatus}
                                      </span>
                                      <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                                        변경 없음
                                      </span>
                                    </div>
                                  ) : item.teacher.status === item.nextStatus ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <span
                                        className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-bold ${getStatusBadgeStyle(
                                          item.nextStatus
                                        )}`}
                                      >
                                        {item.nextStatus}
                                      </span>
                                      <span className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#2563EB]">
                                        {item.hasChange ? '메모 병합' : '동일'}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      <span
                                        className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-bold opacity-75 ${getStatusBadgeStyle(
                                          item.teacher.status
                                        )}`}
                                      >
                                        {item.teacher.status}
                                      </span>
                                      <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                                      <span
                                        className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-extrabold ${getStatusBadgeStyle(
                                          item.nextStatus
                                        )}`}
                                      >
                                        {item.nextStatus}
                                      </span>
                                    </div>
                                  )}
                                </td>
                                <td className="px-2.5 py-2 max-w-[260px]">
                                  {displayedMemo ? (
                                    <span
                                      className={`block truncate font-medium ${
                                        (!isProtected || checked) && item.judgment === '점수미달'
                                          ? 'text-violet-800 font-semibold'
                                          : 'text-slate-600'
                                      }`}
                                      title={displayedMemo}
                                    >
                                      {displayedMemo}
                                    </span>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 bg-slate-50/90">
          <div className="text-xs font-bold text-slate-700 num-tabular">
            {result ? (
              selectedItemsToApply.length > 0 ? (
                <span>
                  반영 선택{' '}
                  <strong className="text-[#2563EB]">{selectedItemsToApply.length}명</strong>
                  {' · '}단 1회 일괄 저장
                </span>
              ) : (
                <span className="text-slate-500">
                  변경 반영할 대상을 선택해 주세요. (현재 기존 명단과 동일한 항목은 자동 제외됨)
                </span>
              )
            ) : (
              <span className="text-slate-500">EsaCheckAgentList.xlsx 파일을 분석합니다.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={applying}
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs sm:text-[13px] font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={!result || selectedItemsToApply.length === 0 || applying || parsing}
              onClick={handleExecuteApply}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#2563EB] px-4 text-xs sm:text-[13px] font-bold text-white hover:bg-[#1D4ED8] shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed num-tabular"
            >
              {applying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  일괄 반영 중...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  선택한 {selectedItemsToApply.length}명 일괄 반영
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
