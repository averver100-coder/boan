import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import type { StudentIpMasterParseResult } from '../utils/studentIpParser';

interface StudentIpMasterModalProps {
  open: boolean;
  quarter: string;
  result: StudentIpMasterParseResult | null;
  parsing: boolean;
  parseError: string;
  applying: boolean;
  onSelectAnotherFile: (file: File) => void;
  onClose: () => void;
  onApply: (result: StudentIpMasterParseResult) => Promise<void>;
}

export const StudentIpMasterModal: React.FC<StudentIpMasterModalProps> = ({
  open,
  quarter,
  result,
  parsing,
  parseError,
  applying,
  onSelectAnotherFile,
  onClose,
  onApply,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [submitError, setSubmitError] = useState<string>('');

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      setSubmitError('');
      onSelectAnotherFile(file);
    }
  };

  const handleExecuteApply = async () => {
    if (!result || applying) return;
    setSubmitError('');
    try {
      await onApply(result);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : '실습실 IP 기준표 반영 중 오류가 발생했습니다.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-ip-master-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 bg-slate-50/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-[#059669] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="student-ip-master-modal-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 truncate"
              >
                실습실 IP 기준표 업로드 미리보기 ({quarter})
              </h2>
              {result && (
                <p className="text-xs font-medium text-slate-500 truncate num-tabular">
                  {result.fileName} · 시트 [{result.sheetName}] · 원본 {result.rawRowCount}행
                  {result.duplicateIpCount > 0
                    ? ` · 중복 IP ${result.duplicateIpCount}건 제거`
                    : ''}
                  {' → '}고유 {result.uniqueIps.length}대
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
              <FileUp className="w-3.5 h-3.5 text-[#059669]" />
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
              <Loader2 className="w-7 h-7 text-[#059669] animate-spin" />
              <p className="text-sm font-bold">
                실습실 IP 기준표 엑셀을 파싱하고 중복 IP를 정리하는 중입니다...
              </p>
            </div>
          ) : parseError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 space-y-2">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                기준표 엑셀 파일을 파싱할 수 없습니다
              </div>
              <p className="text-xs sm:text-sm text-rose-700">{parseError}</p>
            </div>
          ) : result ? (
            <>
              {/* Top KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 num-tabular">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
                  <div className="text-xs font-bold text-emerald-800">고유 등록 IP</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-[#059669]">
                      {result.uniqueIps.length}
                    </span>
                    <span className="text-xs font-bold text-emerald-700">대</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
                  <div className="text-xs font-bold text-slate-700">실습실 구역</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-slate-900">
                      {result.zonePreviews.length}
                    </span>
                    <span className="text-xs font-bold text-slate-600">곳</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
                  <div className="text-xs font-bold text-slate-700">중복 IP 제거</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-slate-800">
                      {result.duplicateIpCount}
                    </span>
                    <span className="text-xs font-bold text-slate-500">건</span>
                  </div>
                </div>

                <div
                  className={`rounded-xl border px-3.5 py-2.5 ${
                    result.undecidedIpCount > 0
                      ? 'border-amber-300 bg-amber-50/70'
                      : 'border-slate-200 bg-slate-50/80'
                  }`}
                >
                  <div className="text-xs font-bold text-amber-900">미정 구역 IP</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span
                      className={`text-2xl font-extrabold ${
                        result.undecidedIpCount > 0 ? 'text-amber-700' : 'text-slate-600'
                      }`}
                    >
                      {result.undecidedIpCount}
                    </span>
                    <span className="text-xs font-bold text-amber-700">대</span>
                  </div>
                </div>
              </div>

              {/* Staff Breakdown (Alphabetical Korean Order) */}
              <div className="space-y-1.5">
                <h3 className="text-xs font-extrabold text-slate-700">
                  담당 실무사별 재계산 요약 ({result.staffPreviews.length}명 · 가나다순)
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 num-tabular">
                  {result.staffPreviews.map((st) => (
                    <div
                      key={st.assignee}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2"
                    >
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {st.assignee}
                      </div>
                      <div className="mt-1 flex items-baseline justify-between text-[11px]">
                        <span className="font-semibold text-slate-500">{st.zoneCount}구역</span>
                        <span className="font-extrabold text-[#059669]">{st.totalCount}대</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Auto-Removed / Merged Zones Notice */}
              {result.removedZones.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2">
                  <Trash2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">
                      기준표에서 삭제·통합된 기존 구역 {result.removedZones.length}곳 자동 정리:
                    </span>{' '}
                    <span className="font-medium">
                      {result.removedZones
                        .map((z) => `${z.name}(${z.assignee}, ${z.totalCount}대)`)
                        .join(', ')}
                    </span>
                  </div>
                </div>
              )}

              {submitError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Zone Breakdown Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                      <tr>
                        <th className="px-3 py-2 w-24">담당 실무사</th>
                        <th className="px-3 py-2">실습실 이름</th>
                        <th className="px-3 py-2 w-28 text-right">총 대수</th>
                        <th className="px-3 py-2 w-24 text-center">변경 구분</th>
                        <th className="px-3 py-2">포함 IP 예시</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.zonePreviews.map((zp) => (
                        <tr
                          key={zp.groupKey}
                          className={
                            zp.isUndecided
                              ? 'bg-amber-50/45 hover:bg-amber-50/80'
                              : 'bg-white hover:bg-slate-50'
                          }
                        >
                          <td className="px-3 py-2 font-bold text-slate-700 whitespace-nowrap">
                            {zp.assignee}
                          </td>
                          <td className="px-3 py-2 font-extrabold text-slate-900">
                            <div className="inline-flex items-center gap-1.5">
                              <span>{zp.labName}</span>
                              {zp.isUndecided && (
                                <span className="inline-flex items-center rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                                  미정
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right num-tabular font-extrabold text-slate-900 whitespace-nowrap">
                            {zp.prevTotalCount !== null && zp.prevTotalCount !== zp.totalCount ? (
                              <span>
                                <span className="text-slate-400 line-through mr-1">
                                  {zp.prevTotalCount}
                                </span>
                                <span className="text-[#059669]">{zp.totalCount}대</span>
                              </span>
                            ) : (
                              <span>{zp.totalCount}대</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            {zp.changeType === 'new' ? (
                              <span className="inline-flex rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-extrabold text-[#2563EB]">
                                신규 추가
                              </span>
                            ) : zp.changeType === 'updated' ? (
                              <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                                대수 갱신
                              </span>
                            ) : (
                              <span className="inline-flex rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                                유지
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 num-tabular text-[11px] text-slate-500 truncate max-w-[260px]">
                            {zp.sampleIps.join(', ')}
                            {zp.totalCount > zp.sampleIps.length
                              ? ` 외 ${zp.totalCount - zp.sampleIps.length}대`
                              : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 bg-slate-50/90">
          <div className="text-xs font-bold text-slate-700 num-tabular">
            {result ? (
              <span>
                고유 <strong className="text-[#059669]">{result.uniqueIps.length}대</strong> ·{' '}
                <strong>{result.zonePreviews.length}개 구역</strong>으로 학생망 기준표 갱신
              </span>
            ) : (
              <span className="text-slate-500">
                실습실 IP_담당자 시트를 분석합니다.
              </span>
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
              disabled={!result || applying || parsing}
              onClick={handleExecuteApply}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#059669] px-4 text-xs sm:text-[13px] font-bold text-white hover:bg-[#047857] shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed num-tabular"
            >
              {applying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  기준표 반영 중...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  실습실 IP 기준표 일괄 반영 ({result?.uniqueIps.length ?? 0}대)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
