import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Filter,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { StudentPcStatus, StudentZoneStatus } from '../types/boan';
import {
  STUDENT_PASS_SCORE_THRESHOLD,
  buildStudentZoneVulnerabilityMemo,
  type StudentEsaMatchedPcItem,
  type StudentEsaParseResult,
  type StudentEsaZonePreviewItem,
} from '../utils/studentIpParser';

interface StudentEsaUploadModalProps {
  open: boolean;
  quarter: string;
  result: StudentEsaParseResult | null;
  parsing: boolean;
  parseError: string;
  applying: boolean;
  onSelectAnotherFile: (file: File) => void;
  onClose: () => void;
  onApply: (selectedZones: StudentEsaZonePreviewItem[]) => Promise<void>;
}

type ModalViewTab =
  | 'zones'
  | 'pcs_new_completed'
  | 'pcs_new_under'
  | 'pcs_protected'
  | 'pcs_unchanged'
  | 'pcs_all';

function getPcBadgeClass(status: StudentPcStatus): string {
  switch (status) {
    case '이행완료':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case '점수미달':
      return 'border-violet-300 bg-violet-50 text-violet-700';
    case '미이행':
      return 'border-rose-300 bg-rose-50 text-rose-700';
    case '제외':
      return 'border-slate-200 bg-slate-100 text-slate-600';
  }
}

function getZoneStatusBadgeClass(status: StudentZoneStatus): string {
  switch (status) {
    case '완료':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case '진행중':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    case '미점검':
      return 'border-rose-300 bg-rose-50 text-rose-700';
    case '제외':
      return 'border-slate-200 bg-slate-100 text-slate-600';
  }
}

function isPcCheckboxLocked(pc: StudentEsaMatchedPcItem): boolean {
  // Rule 3: Excluded PCs are ALWAYS locked and preserved
  return pc.protectedReason === 'excluded';
}

function isPcCheckable(pc: StudentEsaMatchedPcItem): boolean {
  if (isPcCheckboxLocked(pc)) return false;
  // Checkable if actionable change OR completed_keep (Rule 2: default OFF, can be manually toggled)
  return pc.hasChange || pc.protectedReason === 'completed_keep';
}

export const StudentEsaUploadModal: React.FC<StudentEsaUploadModalProps> = ({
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
  const [viewTab, setViewTab] = useState<ModalViewTab>('zones');
  const [onlyToApply, setOnlyToApply] = useState<boolean>(false);
  const [selectedPcIps, setSelectedPcIps] = useState<Set<string>>(new Set());
  const [submitError, setSubmitError] = useState<string>('');

  useEffect(() => {
    if (!result) {
      setSelectedPcIps(new Set());
      setSubmitError('');
      return;
    }
    // Initialize per-PC checkboxes strictly from defaultSelected:
    // - Rule 1 (완료 -> 점수미달 <80점): default ON
    // - Rule 2 (완료 + 공란): default OFF
    // - Rule 3 (제외): locked OFF
    const initialIps = new Set<string>();
    result.zonePreviews.forEach((zp) => {
      if (zp.rowCategory === 'excluded_keep') return;
      zp.pcs.forEach((pc) => {
        if (pc.defaultSelected && !isPcCheckboxLocked(pc)) {
          initialIps.add(pc.ip);
        }
      });
    });
    setSelectedPcIps(initialIps);
    setViewTab('zones');
    setOnlyToApply(false);
    setSubmitError('');
  }, [result]);

  // Dynamically recompute effective zone previews whenever individual PC checkboxes change
  const effectiveZonePreviews = useMemo<StudentEsaZonePreviewItem[]>(() => {
    if (!result) return [];
    return result.zonePreviews.map((zp) => {
      if (zp.rowCategory === 'excluded_keep') {
        return zp;
      }

      const effectivePcs: StudentEsaMatchedPcItem[] = zp.pcs.map((pc) => {
        if (pc.protectedReason === 'excluded') {
          return {
            ...pc,
            nextStatus: '제외',
            hasChange: false,
          };
        }

        const isChecked = selectedPcIps.has(pc.ip);

        if (pc.protectedReason === 'completed_keep') {
          // Rule 2: Default OFF -> keep '이행완료'; only if manually checked ON -> revert to '미이행'
          return isChecked
            ? {
                ...pc,
                nextStatus: '미이행',
                hasChange: true,
              }
            : {
                ...pc,
                nextStatus: '이행완료',
                hasChange: false,
              };
        }

        if (pc.hasChange) {
          // Rule 1 & normal changes: if checked ON -> apply nextStatus; if unchecked -> keep prevStatus
          return isChecked
            ? pc
            : {
                ...pc,
                nextStatus: pc.prevStatus,
                hasChange: false,
              };
        }

        return {
          ...pc,
          nextStatus: pc.prevStatus,
          hasChange: false,
        };
      });

      const completedPcCount = effectivePcs.filter(
        (p) => p.nextStatus === '이행완료'
      ).length;
      const underScorePcCount = effectivePcs.filter(
        (p) => p.nextStatus === '점수미달'
      ).length;
      const incompletePcCount = effectivePcs.filter(
        (p) => p.nextStatus === '미이행'
      ).length;
      const excludedPcCount = effectivePcs.filter(
        (p) => p.nextStatus === '제외'
      ).length;

      const changedPcCount = effectivePcs.filter((p) => p.hasChange).length;
      const nextCompletedCount = completedPcCount + excludedPcCount;
      const nextStatus: StudentZoneStatus =
        zp.totalCount > 0 && excludedPcCount === zp.totalCount
          ? '제외'
          : zp.totalCount > 0 && nextCompletedCount >= zp.totalCount
            ? '완료'
            : nextCompletedCount > 0
              ? '진행중'
              : '미점검';

      const underScorePcs = effectivePcs
        .filter((p) => p.nextStatus === '점수미달')
        .map((p) => ({
          ip: p.ip,
          computerName: p.computerName,
          score: p.score,
          vulnerableItems: p.vulnerableItems,
        }));

      const nextMemo =
        changedPcCount > 0 || zp.prevCompletedCount !== nextCompletedCount
          ? buildStudentZoneVulnerabilityMemo(zp.prevMemo, underScorePcs)
          : zp.prevMemo;

      const hasEffectiveChange =
        changedPcCount > 0 ||
        zp.prevCompletedCount !== nextCompletedCount ||
        zp.prevStatus !== nextStatus ||
        zp.prevMemo !== nextMemo;

      return {
        ...zp,
        nextCompletedCount,
        completedPcCount,
        underScorePcCount,
        incompletePcCount,
        excludedPcCount,
        changedPcCount,
        nextStatus,
        nextMemo,
        hasChange: hasEffectiveChange,
        pcs: effectivePcs,
      };
    });
  }, [result, selectedPcIps]);

  const selectedZonesToApply = useMemo(
    () =>
      effectiveZonePreviews.filter(
        (zp) => zp.rowCategory !== 'excluded_keep' && zp.hasChange
      ),
    [effectiveZonePreviews]
  );

  const selectedZoneIdSet = useMemo(
    () => new Set(selectedZonesToApply.map((z) => z.zone.id)),
    [selectedZonesToApply]
  );

  const visibleZones = useMemo(() => {
    return effectiveZonePreviews.filter((zp) => {
      if (onlyToApply && !selectedZoneIdSet.has(zp.zone.id)) {
        return false;
      }
      return true;
    });
  }, [effectiveZonePreviews, onlyToApply, selectedZoneIdSet]);

  const visiblePcs = useMemo<StudentEsaMatchedPcItem[]>(() => {
    if (!result) return [];
    switch (viewTab) {
      case 'pcs_new_completed':
        return result.matchedPcs.filter((p) => p.diffCategory === 'new_completed');
      case 'pcs_new_under':
        return result.matchedPcs.filter((p) => p.diffCategory === 'new_under_score');
      case 'pcs_protected':
        return result.matchedPcs.filter((p) => p.diffCategory === 'protected_keep');
      case 'pcs_unchanged':
        return result.matchedPcs.filter((p) => p.diffCategory === 'unchanged');
      default:
        return result.matchedPcs;
    }
  }, [result, viewTab]);

  const selectedChangedPcCount = useMemo(
    () => selectedZonesToApply.reduce((sum, zp) => sum + zp.changedPcCount, 0),
    [selectedZonesToApply]
  );

  const visibleToggleableZones = useMemo(
    () =>
      (result?.zonePreviews || []).filter(
        (zp) =>
          zp.rowCategory !== 'excluded_keep' &&
          visibleZones.some((vz) => vz.zone.id === zp.zone.id) &&
          zp.pcs.some((pc) => pc.defaultSelected && !isPcCheckboxLocked(pc))
      ),
    [result, visibleZones]
  );

  const allVisibleZonesChecked =
    visibleToggleableZones.length > 0 &&
    visibleToggleableZones.every((zp) => selectedZoneIdSet.has(zp.zone.id));

  const visibleSelectablePcs = useMemo(
    () => visiblePcs.filter((pc) => pc.defaultSelected && !isPcCheckboxLocked(pc)),
    [visiblePcs]
  );

  const allVisiblePcsChecked =
    visibleSelectablePcs.length > 0 &&
    visibleSelectablePcs.every((pc) => selectedPcIps.has(pc.ip));

  if (!open) return null;

  const totalPreFiltered = result
    ? result.excludedWirelessCount +
      result.excludedTeacherNetCount +
      result.excludedUnregisteredCount
    : 0;

  const handleToggleZone = (zoneId: string) => {
    const rawZone = result?.zonePreviews.find((z) => z.zone.id === zoneId);
    if (!rawZone || rawZone.rowCategory === 'excluded_keep') return;

    const currentlyChecked = selectedZoneIdSet.has(zoneId);
    setSelectedPcIps((prev) => {
      const next = new Set(prev);
      if (currentlyChecked) {
        rawZone.pcs.forEach((pc) => next.delete(pc.ip));
      } else {
        const defaultTargets = rawZone.pcs.filter(
          (pc) => pc.defaultSelected && !isPcCheckboxLocked(pc)
        );
        if (defaultTargets.length > 0) {
          defaultTargets.forEach((pc) => next.add(pc.ip));
        } else {
          // If a completed_keep zone is manually checked by user, toggle its completed_keep PCs
          rawZone.pcs
            .filter((pc) => isPcCheckable(pc))
            .forEach((pc) => next.add(pc.ip));
        }
      }
      return next;
    });
  };

  const handleToggleAllVisibleZones = () => {
    setSelectedPcIps((prev) => {
      const next = new Set(prev);
      if (allVisibleZonesChecked) {
        visibleToggleableZones.forEach((zp) => {
          zp.pcs.forEach((pc) => next.delete(pc.ip));
        });
      } else {
        visibleToggleableZones.forEach((zp) => {
          zp.pcs.forEach((pc) => {
            if (pc.defaultSelected && !isPcCheckboxLocked(pc)) {
              next.add(pc.ip);
            }
          });
        });
      }
      return next;
    });
  };

  const handleTogglePc = (pc: StudentEsaMatchedPcItem) => {
    if (!isPcCheckable(pc)) return;
    setSelectedPcIps((prev) => {
      const next = new Set(prev);
      if (next.has(pc.ip)) next.delete(pc.ip);
      else next.add(pc.ip);
      return next;
    });
  };

  const handleToggleAllVisiblePcs = () => {
    setSelectedPcIps((prev) => {
      const next = new Set(prev);
      if (allVisiblePcsChecked) {
        visibleSelectablePcs.forEach((pc) => next.delete(pc.ip));
      } else {
        visibleSelectablePcs.forEach((pc) => next.add(pc.ip));
      }
      return next;
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      setSubmitError('');
      onSelectAnotherFile(file);
    }
  };

  const handleExecuteApply = async () => {
    if (selectedZonesToApply.length === 0 || applying) return;
    setSubmitError('');
    try {
      await onApply(selectedZonesToApply);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : '학생망 점검 결과 반영 중 오류가 발생했습니다.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-esa-modal-title"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 bg-slate-50/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-[#059669] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="student-esa-modal-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 truncate"
              >
                학생망 내PC지키미 결과 업로드 미리보기 ({quarter})
              </h2>
              {result && (
                <p className="text-xs font-medium text-slate-500 truncate num-tabular">
                  {result.fileName} · 기준 {STUDENT_PASS_SCORE_THRESHOLD}점 이상 이행완료 · 학생망 매칭{' '}
                  {result.matchedExcelRows}행 (기준표 {result.matchedPcs.length}대)
                  {result.duplicateExcelIpCount > 0
                    ? ` · 동일 IP 중복 ${result.duplicateExcelIpCount}건 최고점(Math.max) 우선 적용`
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
                무선망·교사망·미등록 IP를 사전 제외하고 학생망 IP와 1:1 매칭하는 중입니다...
              </p>
            </div>
          ) : parseError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 space-y-2">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                학생망 점검 결과를 파싱할 수 없습니다
              </div>
              <p className="text-xs sm:text-sm text-rose-700">{parseError}</p>
            </div>
          ) : result ? (
            <>
              {/* Step-0 Pre-filter Notice Strip */}
              {totalPreFiltered > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-600 num-tabular">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                    <Filter className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                    파싱 최우선 자동 제외 ({totalPreFiltered}행)
                  </span>
                  {result.excludedWirelessCount > 0 && (
                    <span>
                      무선망(10.248.x.x){' '}
                      <strong className="text-slate-800">{result.excludedWirelessCount}건</strong>
                    </span>
                  )}
                  {result.excludedTeacherNetCount > 0 && (
                    <span>
                      교사망(10.65.x.x){' '}
                      <strong className="text-slate-800">{result.excludedTeacherNetCount}건</strong>
                    </span>
                  )}
                  {result.excludedUnregisteredCount > 0 && (
                    <span>
                      기준표 미등록 IP{' '}
                      <strong className="text-slate-800">
                        {result.excludedUnregisteredCount}건
                      </strong>
                    </span>
                  )}
                </div>
              )}

              {/* 4 Diff Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 num-tabular">
                <button
                  type="button"
                  onClick={() => setViewTab('pcs_new_completed')}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    viewTab === 'pcs_new_completed'
                      ? 'border-emerald-400 bg-emerald-50 ring-1 ring-emerald-300'
                      : 'border-emerald-200 bg-emerald-50/55 hover:bg-emerald-50'
                  }`}
                >
                  <div className="text-xs font-bold text-emerald-800">신규 완료 전환</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-emerald-700">
                      {result.counts.newCompletedPcs}
                    </span>
                    <span className="text-xs font-bold text-emerald-700">대</span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-emerald-700/80">
                    전체 완료 예정 {result.counts.completedPcs}대
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setViewTab('pcs_new_under')}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    viewTab === 'pcs_new_under'
                      ? 'border-violet-400 bg-violet-50 ring-1 ring-violet-300'
                      : 'border-violet-300/90 bg-violet-50/55 hover:bg-violet-50'
                  }`}
                >
                  <div className="text-xs font-bold text-violet-800">점수미달 신규</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-violet-600">
                      {result.counts.newUnderScorePcs}
                    </span>
                    <span className="text-xs font-bold text-violet-700">대</span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-violet-700/85">
                    {result.counts.completedToUnderScorePcs > 0
                      ? `기존 완료→미달 하향 ${result.counts.completedToUnderScorePcs}대 포함 (기본 ON)`
                      : `${STUDENT_PASS_SCORE_THRESHOLD}점 미만 취약 발견`}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setViewTab('pcs_protected')}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    viewTab === 'pcs_protected'
                      ? 'border-indigo-400 bg-indigo-50 ring-1 ring-indigo-300'
                      : 'border-indigo-200 bg-indigo-50/50 hover:bg-indigo-50'
                  }`}
                >
                  <div className="inline-flex items-center gap-1 text-xs font-bold text-indigo-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    제외/기존완료 유지
                  </div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-indigo-700">
                      {result.counts.protectedKeepPcs}
                    </span>
                    <span className="text-xs font-bold text-indigo-700">대</span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-indigo-700/80">
                    공란(전원꺼짐) 완료유지 · 제외 잠금
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setViewTab('pcs_unchanged')}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    viewTab === 'pcs_unchanged'
                      ? 'border-slate-400 bg-slate-100 ring-1 ring-slate-300'
                      : 'border-slate-200 bg-slate-50/80 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-700">변경 없음</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-slate-700">
                      {result.counts.unchangedPcs}
                    </span>
                    <span className="text-xs font-bold text-slate-500">대</span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                    미이행 잔여 {result.counts.incompletePcs}대
                  </div>
                </button>
              </div>

              {/* Zone Protection & Classification Strip */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/85 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs num-tabular">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                    실제 변경 구역
                    <strong className="font-extrabold">{result.counts.zonesToApply}곳</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 font-bold text-slate-700">
                    <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                    제외 유지
                    <strong className="font-extrabold">{result.counts.zonesExcludedKeep}곳</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-bold text-indigo-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    기존 완료 유지
                    <strong className="font-extrabold">
                      {result.counts.zonesCompletedKeep}곳
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-600">
                    변경 없음
                    <strong className="font-extrabold">{result.counts.zonesUnchanged}곳</strong>
                  </span>
                </div>

                {viewTab === 'zones' && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={onlyToApply}
                    onClick={() => setOnlyToApply((prev) => !prev)}
                    className={`inline-flex items-center gap-2 h-8 px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer select-none num-tabular ${
                      onlyToApply
                        ? 'border-[#059669] bg-[#059669] text-white shadow-2xs'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${
                        onlyToApply ? 'bg-white' : 'bg-slate-400'
                      }`}
                    />
                    반영 예정 구역만 보기 ({selectedZonesToApply.length}곳)
                  </button>
                )}
              </div>

              {/* View Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                  {(
                    [
                      { id: 'zones', label: `실습실 구역별 요약 (${result.zonePreviews.length})` },
                      {
                        id: 'pcs_new_completed',
                        label: `신규 완료 (${result.counts.newCompletedPcs})`,
                      },
                      {
                        id: 'pcs_new_under',
                        label: `점수미달 신규 (${result.counts.newUnderScorePcs})`,
                      },
                      {
                        id: 'pcs_protected',
                        label: `제외/완료 유지 (${result.counts.protectedKeepPcs})`,
                      },
                      {
                        id: 'pcs_unchanged',
                        label: `변경 없음 (${result.counts.unchangedPcs})`,
                      },
                      { id: 'pcs_all', label: `개별 IP 전체 (${result.matchedPcs.length})` },
                    ] as Array<{ id: ModalViewTab; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setViewTab(tab.id)}
                      className={`h-7 px-2.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer num-tabular ${
                        viewTab === tab.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <span className="text-[11px] font-medium text-slate-500">
                  80점 미만 실측 시 하향 반영(ON) · 공란 시 완료 유지(OFF) · 제외 항상 잠금
                </span>
              </div>

              {submitError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Table View */}
              {viewTab === 'zones' ? (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                        <tr>
                          <th className="w-10 px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={allVisibleZonesChecked}
                              onChange={handleToggleAllVisibleZones}
                              aria-label="표시된 변경 구역 전체 선택"
                              className="h-4 w-4 rounded border-slate-400 text-[#059669] cursor-pointer"
                            />
                          </th>
                          <th className="px-2.5 py-2 whitespace-nowrap">실습실 · 담당자</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">변경분 요약</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">완료 대수 변화</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">반영 상태</th>
                          <th className="px-2.5 py-2">자동 기록 메모 (취약 PC)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleZones.length === 0 ? (
                          <tr>
                            <td
                              colSpan={6}
                              className="px-4 py-10 text-center text-slate-500 font-medium"
                            >
                              선택한 조건에 해당하는 구역이 없습니다.
                            </td>
                          </tr>
                        ) : (
                          visibleZones.map((zp, idx) => {
                            const isExcludedZone = zp.rowCategory === 'excluded_keep';
                            const checked = selectedZoneIdSet.has(zp.zone.id);
                            const isProtected =
                              isExcludedZone || zp.rowCategory === 'completed_keep';
                            const countDelta = zp.nextCompletedCount - zp.prevCompletedCount;
                            const displayedMemo =
                              isProtected && !checked ? zp.prevMemo : zp.nextMemo;

                            return (
                              <tr
                                key={`${zp.zone.id}-${idx}`}
                                className={`transition-colors ${
                                  checked
                                    ? zp.completedToUnderScoreCount > 0 && countDelta < 0
                                      ? 'bg-violet-50/45 hover:bg-violet-50/75'
                                      : 'bg-emerald-50/40 hover:bg-emerald-50/75'
                                    : isProtected || zp.rowCategory === 'unchanged'
                                      ? 'bg-slate-50/85 opacity-75 hover:opacity-100'
                                      : 'bg-white hover:bg-slate-50'
                                }`}
                              >
                                <td className="px-3 py-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={isExcludedZone}
                                    onChange={() => handleToggleZone(zp.zone.id)}
                                    aria-label={`${zp.zone.name} 반영 선택`}
                                    title={
                                      isExcludedZone
                                        ? '제외 상태인 구역은 항상 제외로 유지됩니다'
                                        : undefined
                                    }
                                    className="h-4 w-4 rounded border-slate-400 text-[#059669] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                                  />
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5 font-extrabold text-slate-900">
                                    <span>{zp.zone.name}</span>
                                    {zp.isUndecided && (
                                      <span className="inline-flex rounded border border-amber-300 bg-amber-100 px-1 py-0.5 text-[10px] font-extrabold text-amber-800">
                                        미정
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-semibold text-slate-500">
                                    {zp.zone.assignee} · 총 {zp.totalCount}대
                                  </div>
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap num-tabular">
                                  <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold">
                                    {zp.newCompletedPcCount > 0 && (
                                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
                                        +신규완료 {zp.newCompletedPcCount}
                                      </span>
                                    )}
                                    {zp.completedToUnderScoreCount > 0 && (
                                      <span className="rounded border border-violet-300 bg-violet-100/80 px-1.5 py-0.5 text-violet-800">
                                        완료→미달 하향 {zp.completedToUnderScoreCount}
                                      </span>
                                    )}
                                    {zp.newUnderScorePcCount - zp.completedToUnderScoreCount > 0 && (
                                      <span className="rounded border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-violet-700">
                                        미달신규{' '}
                                        {zp.newUnderScorePcCount - zp.completedToUnderScoreCount}
                                      </span>
                                    )}
                                    {zp.protectedKeepPcCount > 0 && (
                                      <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-indigo-700">
                                        보호유지 {zp.protectedKeepPcCount}
                                      </span>
                                    )}
                                    {zp.newCompletedPcCount === 0 &&
                                      zp.newUnderScorePcCount === 0 &&
                                      zp.protectedKeepPcCount === 0 && (
                                        <span className="text-slate-400">
                                          변동 없음 ({zp.unchangedPcCount}대)
                                        </span>
                                      )}
                                  </div>
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap num-tabular font-extrabold">
                                  <div className="inline-flex items-center gap-1">
                                    <span className="text-slate-500">
                                      {zp.prevCompletedCount}/{zp.totalCount}
                                    </span>
                                    <ArrowRight className="w-3 h-3 text-slate-400" />
                                    <span
                                      className={
                                        countDelta < 0
                                          ? 'text-violet-700'
                                          : zp.nextCompletedCount >= zp.totalCount
                                            ? 'text-emerald-700'
                                            : 'text-slate-900'
                                      }
                                    >
                                      {zp.nextCompletedCount}/{zp.totalCount}대
                                    </span>
                                    {countDelta !== 0 && (
                                      <span
                                        className={`text-[11px] font-bold ${
                                          countDelta < 0 ? 'text-rose-600' : 'text-emerald-600'
                                        }`}
                                      >
                                        ({countDelta > 0 ? `+${countDelta}` : countDelta})
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap">
                                  {isExcludedZone ? (
                                    <span className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                      <Lock className="w-2.5 h-2.5 shrink-0" />
                                      제외 항상 유지
                                    </span>
                                  ) : zp.rowCategory === 'completed_keep' && !checked ? (
                                    <span className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                      <ShieldCheck className="w-3 h-3 shrink-0" />
                                      기존 완료 유지
                                    </span>
                                  ) : !checked ? (
                                    <span className="inline-flex rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                                      변경 없음
                                    </span>
                                  ) : (
                                    <span
                                      className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-extrabold ${getZoneStatusBadgeClass(
                                        zp.nextStatus
                                      )}`}
                                    >
                                      {zp.nextStatus}
                                    </span>
                                  )}
                                </td>
                                <td className="px-2.5 py-2 max-w-[260px]">
                                  {displayedMemo ? (
                                    <span
                                      className={`block truncate font-medium ${
                                        (!isProtected || checked) && zp.underScorePcCount > 0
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
              ) : (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                        <tr>
                          <th className="w-10 px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={allVisiblePcsChecked}
                              onChange={handleToggleAllVisiblePcs}
                              aria-label="표시된 변경 PC 전체 선택"
                              className="h-4 w-4 rounded border-slate-400 text-[#059669] cursor-pointer"
                            />
                          </th>
                          <th className="px-2.5 py-2 whitespace-nowrap">IP 주소</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">컴퓨터 이름</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">실습실 · 담당자</th>
                          <th className="px-2.5 py-2 w-16 text-right whitespace-nowrap">점수</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">상태 변경 / 보호 규칙</th>
                          <th className="px-2.5 py-2">세부 취약 항목</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visiblePcs.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="px-4 py-10 text-center text-slate-500 font-medium"
                            >
                              해당 조건의 PC가 없습니다.
                            </td>
                          </tr>
                        ) : (
                          visiblePcs.map((pc) => {
                            const locked = isPcCheckboxLocked(pc);
                            const checkable = isPcCheckable(pc);
                            const checked = selectedPcIps.has(pc.ip);
                            const displayedNextStatus: StudentPcStatus = locked
                              ? '제외'
                              : pc.protectedReason === 'completed_keep'
                                ? checked
                                  ? '미이행'
                                  : '이행완료'
                                : pc.hasChange
                                  ? checked
                                    ? pc.nextStatus
                                    : pc.prevStatus
                                  : pc.prevStatus;

                            return (
                              <tr
                                key={pc.ip}
                                className={`transition-colors ${
                                  checked
                                    ? pc.protectedReason === 'completed_underscore_alert'
                                      ? 'bg-violet-50/45 hover:bg-violet-50/75'
                                      : 'bg-emerald-50/35 hover:bg-emerald-50/65'
                                    : locked || pc.protectedReason === 'completed_keep'
                                      ? 'bg-slate-50/80 opacity-80 hover:opacity-100'
                                      : 'bg-white hover:bg-slate-50'
                                }`}
                              >
                                <td className="px-3 py-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!checkable}
                                    onChange={() => handleTogglePc(pc)}
                                    aria-label={`${pc.ip} 반영 선택`}
                                    title={
                                      locked
                                        ? '제외 상태인 PC는 항상 제외로 유지됩니다'
                                        : !checkable
                                          ? '변경 사항이 없는 PC입니다'
                                          : undefined
                                    }
                                    className="h-4 w-4 rounded border-slate-400 text-[#059669] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                                  />
                                </td>
                                <td className="px-2.5 py-2 num-tabular font-bold text-slate-800 whitespace-nowrap">
                                  {pc.ip}
                                </td>
                                <td className="px-2.5 py-2 font-medium text-slate-700 whitespace-nowrap">
                                  {pc.computerName || '—'}
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap">
                                  <span className="font-bold text-slate-800">{pc.labName}</span>
                                  <span className="ml-1.5 text-[11px] text-slate-500">
                                    {pc.assignee}
                                  </span>
                                </td>
                                <td className="px-2.5 py-2 text-right num-tabular font-extrabold whitespace-nowrap">
                                  {pc.score !== null ? (
                                    <span
                                      className={
                                        pc.score >= STUDENT_PASS_SCORE_THRESHOLD
                                          ? 'text-emerald-700'
                                          : 'text-violet-600'
                                      }
                                    >
                                      {pc.score}점
                                    </span>
                                  ) : (
                                    <span className="text-slate-400 font-semibold">공란</span>
                                  )}
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    {pc.prevStatus !== displayedNextStatus ? (
                                      <>
                                        <span
                                          className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-bold opacity-80 ${getPcBadgeClass(
                                            pc.prevStatus
                                          )}`}
                                        >
                                          {pc.prevStatus}
                                        </span>
                                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                                        <span
                                          className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-extrabold ${getPcBadgeClass(
                                            displayedNextStatus
                                          )}`}
                                        >
                                          {displayedNextStatus}
                                        </span>
                                      </>
                                    ) : (
                                      <span
                                        className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-bold ${getPcBadgeClass(
                                          displayedNextStatus
                                        )}`}
                                      >
                                        {displayedNextStatus}
                                      </span>
                                    )}

                                    {pc.protectedReason === 'excluded' && (
                                      <span className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                        <Lock className="w-2.5 h-2.5 shrink-0" />
                                        제외 항상 유지
                                      </span>
                                    )}
                                    {pc.protectedReason === 'completed_keep' && !checked && (
                                      <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                        공란 · 완료 유지
                                      </span>
                                    )}
                                    {pc.protectedReason === 'completed_underscore_alert' && (
                                      <span className="rounded border border-violet-300 bg-violet-100/80 px-1.5 py-0.5 text-[10px] font-bold text-violet-800">
                                        {checked ? '80점↓ 하향 반영' : '하향 보류'}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-2.5 py-2 text-slate-600 max-w-[230px] truncate">
                                  {pc.vulnerableItems.length > 0
                                    ? pc.vulnerableItems.join(', ')
                                    : '—'}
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
              selectedZonesToApply.length > 0 ? (
                <span>
                  변경 구역{' '}
                  <strong className="text-[#059669]">{selectedZonesToApply.length}곳</strong>
                  {' · '}변경 PC{' '}
                  <strong className="text-[#059669]">{selectedChangedPcCount}대</strong>
                  {' · '}단 1회 일괄 저장
                </span>
              ) : (
                <span className="text-slate-500">
                  반영할 변경 구역이 없습니다. (공란 완료 유지·제외 잠금·변경 없음 구역 자동 제외됨)
                </span>
              )
            ) : (
              <span className="text-slate-500">학생망 내PC지키미 결과를 분석합니다.</span>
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
              disabled={!result || selectedZonesToApply.length === 0 || applying || parsing}
              onClick={handleExecuteApply}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#059669] px-4 text-xs sm:text-[13px] font-bold text-white hover:bg-[#047857] shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed num-tabular"
            >
              {applying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  일괄 반영 중...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  일괄 반영 실행 ({selectedZonesToApply.length}개 구역)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
