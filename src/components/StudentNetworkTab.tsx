import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  ClipboardCopy,
  Minus,
  Plus,
  RefreshCw,
  Save,
} from 'lucide-react';
import {
  STUDENT_MEMO_PRESETS,
  type StudentZoneRecord,
  type StudentZoneStatus,
} from '../types/boan';
import { copyTextToClipboard } from '../utils/clipboard';
import { buildStaffStudentNotice } from '../utils/messengerHelper.js';

interface StudentNetworkTabProps {
  quarter: string;
  zones: StudentZoneRecord[];
  loading: boolean;
  savingZoneIds: Record<string, boolean>;
  onUpdateZone: (
    zone: StudentZoneRecord,
    updates: { checkedCount: number; memo: string }
  ) => Promise<void>;
  onOpenRoster?: () => void;
  onRefresh: () => void;
  onNotify?: (message: string, tone?: 'default' | 'error') => void;
  scrollContainerRef?: (el: HTMLElement | null) => void;
}

interface ZoneDraft {
  checkedInput: string;
  memo: string;
}

function getZoneCompletedCount(zone: StudentZoneRecord): number {
  const total = Math.max(0, Number(zone.totalCount) || 0);
  const raw = zone.completedCount ?? zone.checkedCount;
  const numeric = Number(raw);
  if (zone.status === '완료' && total > 0 && (!Number.isFinite(numeric) || numeric <= 0)) {
    return total;
  }
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(total > 0 ? total : Number.MAX_SAFE_INTEGER, Math.round(numeric)));
}

function getZoneStatus(checked: number, total: number, rawStatus?: StudentZoneStatus): StudentZoneStatus {
  if (total > 0 && checked >= total) return '완료';
  if (checked > 0) return '진행중';
  if (rawStatus === '완료' && total === 0) return '완료';
  return '미점검';
}

function getStatusBadgeClass(status: StudentZoneStatus): string {
  switch (status) {
    case '완료':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case '진행중':
      return 'border-teal-300 bg-teal-50 text-teal-800';
    case '미점검':
      return 'border-rose-300 bg-rose-50 text-rose-800';
  }
}

export const StudentNetworkTab: React.FC<StudentNetworkTabProps> = ({
  quarter,
  zones,
  loading,
  savingZoneIds,
  onUpdateZone,
  onOpenRoster,
  onRefresh,
  onNotify,
  scrollContainerRef,
}) => {
  const [selectedStaff, setSelectedStaff] = useState<string>('전체');
  const [onlyIncomplete, setOnlyIncomplete] = useState<boolean>(false);
  const [drafts, setDrafts] = useState<Record<string, ZoneDraft>>({});
  const [activeMemoZoneId, setActiveMemoZoneId] = useState<string | null>(null);
  const [copiedStaffName, setCopiedStaffName] = useState<string | null>(null);
  const prevZonesMapRef = useRef<Map<string, StudentZoneRecord>>(new Map());
  const prevQuarterRef = useRef<string>(quarter);

  // Sync local drafts when zones change from server/demo storage without clobbering
  // unsaved edits on other rows during a single-zone save.
  useEffect(() => {
    const quarterChanged = prevQuarterRef.current !== quarter;
    const prevMap = prevZonesMapRef.current;

    setDrafts((prev) => {
      const next: Record<string, ZoneDraft> = {};
      zones.forEach((z) => {
        const completed = getZoneCompletedCount(z);
        const existingDraft = prev[z.id];
        const prevZone = prevMap.get(z.id);
        const serverChanged =
          quarterChanged ||
          !prevZone ||
          getZoneCompletedCount(prevZone) !== completed ||
          (prevZone.memo || '') !== (z.memo || '') ||
          (prevZone.updatedAt || '') !== (z.updatedAt || '');

        next[z.id] =
          !existingDraft || serverChanged
            ? {
                checkedInput: String(completed),
                memo: z.memo || '',
              }
            : existingDraft;
      });
      return next;
    });

    prevQuarterRef.current = quarter;
    prevZonesMapRef.current = new Map(zones.map((z) => [z.id, z]));
  }, [zones, quarter]);

  // Dynamically extract unique staff names from current zones
  const staffSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        zoneCount: number;
        completedZoneCount: number;
        totalCount: number;
        checkedCount: number;
        remainingCount: number;
        pct: number;
      }
    >();

    zones.forEach((z) => {
      const name = (z.assignee || '미배정').trim();
      const entry = map.get(name) || {
        name,
        zoneCount: 0,
        completedZoneCount: 0,
        totalCount: 0,
        checkedCount: 0,
        remainingCount: 0,
        pct: 0,
      };
      const total = Math.max(0, Number(z.totalCount) || 0);
      const completed = getZoneCompletedCount(z);
      const status = getZoneStatus(completed, total, z.status);
      entry.zoneCount += 1;
      if (status === '완료') entry.completedZoneCount += 1;
      entry.totalCount += total;
      entry.checkedCount += completed;
      entry.remainingCount += Math.max(0, total - completed);
      map.set(name, entry);
    });

    return Array.from(map.values()).map((item) => ({
      ...item,
      pct:
        item.totalCount > 0
          ? Math.round((item.checkedCount / item.totalCount) * 1000) / 10
          : 0,
    }));
  }, [zones]);

  // Reset selectedStaff if it no longer exists in dynamically extracted list
  useEffect(() => {
    if (
      selectedStaff !== '전체' &&
      !staffSummaries.some((s) => s.name === selectedStaff)
    ) {
      setSelectedStaff('전체');
    }
  }, [selectedStaff, staffSummaries]);

  const overall = useMemo(() => {
    const totalPcs = zones.reduce((sum, z) => sum + Math.max(0, Number(z.totalCount) || 0), 0);
    const checkedPcs = zones.reduce((sum, z) => sum + getZoneCompletedCount(z), 0);
    const remainingPcs = Math.max(0, totalPcs - checkedPcs);
    const completedZones = zones.filter((z) => {
      const total = Math.max(0, Number(z.totalCount) || 0);
      const completed = getZoneCompletedCount(z);
      return getZoneStatus(completed, total, z.status) === '완료';
    }).length;
    const pct = totalPcs > 0 ? Math.round((checkedPcs / totalPcs) * 1000) / 10 : 0;
    const incompleteStaffCount = staffSummaries.filter((s) => s.remainingCount > 0).length;

    return {
      totalPcs,
      checkedPcs,
      remainingPcs,
      completedZones,
      pct,
      incompleteStaffCount,
    };
  }, [zones, staffSummaries]);

  const filteredZones = useMemo(() => {
    return zones.filter((z) => {
      if (selectedStaff !== '전체' && (z.assignee || '미배정').trim() !== selectedStaff) {
        return false;
      }
      if (onlyIncomplete) {
        const total = Math.max(0, Number(z.totalCount) || 0);
        const completed = getZoneCompletedCount(z);
        if (getZoneStatus(completed, total, z.status) === '완료') {
          return false;
        }
      }
      return true;
    });
  }, [zones, selectedStaff, onlyIncomplete]);

  const getDraft = (zone: StudentZoneRecord): ZoneDraft => {
    return (
      drafts[zone.id] || {
        checkedInput: String(getZoneCompletedCount(zone)),
        memo: zone.memo || '',
      }
    );
  };

  const updateDraft = (zoneId: string, patch: Partial<ZoneDraft>) => {
    setDrafts((prev) => {
      const curr = prev[zoneId] || { checkedInput: '0', memo: '' };
      return {
        ...prev,
        [zoneId]: { ...curr, ...patch },
      };
    });
  };

  const clampCount = (raw: string | number, max: number): number => {
    const num = Number(raw);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(max, Math.round(num)));
  };

  const handleStepCount = async (zone: StudentZoneRecord, delta: number) => {
    const draft = getDraft(zone);
    const currentBase = clampCount(draft.checkedInput, zone.totalCount);
    const nextCount = clampCount(currentBase + delta, zone.totalCount);
    updateDraft(zone.id, { checkedInput: String(nextCount) });
    await onUpdateZone(zone, { checkedCount: nextCount, memo: draft.memo.trim() });
  };

  const handleCompleteAll = async (zone: StudentZoneRecord) => {
    const draft = getDraft(zone);
    const fullCount = Math.max(0, Number(zone.totalCount) || 0);
    updateDraft(zone.id, { checkedInput: String(fullCount) });
    await onUpdateZone(zone, { checkedCount: fullCount, memo: draft.memo.trim() });
  };

  const handleSaveDraft = async (zone: StudentZoneRecord) => {
    const draft = getDraft(zone);
    const clamped = clampCount(draft.checkedInput, zone.totalCount);
    updateDraft(zone.id, { checkedInput: String(clamped) });
    await onUpdateZone(zone, {
      checkedCount: clamped,
      memo: draft.memo.trim(),
    });
  };

  const handleAppendMemoPreset = (zone: StudentZoneRecord, preset: string) => {
    const draft = getDraft(zone);
    const current = draft.memo.trim();
    const nextMemo = !current
      ? preset
      : current.includes(preset)
        ? current
        : `${current} · ${preset}`;
    updateDraft(zone.id, { memo: nextMemo });
  };

  const handleCopyStaffNotice = async (staffName: string) => {
    const result = buildStaffStudentNotice({
      quarter,
      staffName,
      zones,
    });
    if (result.incompleteCount === 0) {
      onNotify?.(`${staffName} 선생님의 모든 담당 구역이 100% 완료되었습니다.`);
      return;
    }
    const ok = await copyTextToClipboard(result.text);
    if (ok) {
      setCopiedStaffName(staffName);
      setTimeout(() => {
        setCopiedStaffName((curr) => (curr === staffName ? null : curr));
      }, 2200);
      onNotify?.(
        `${staffName} 선생님 미완료 ${result.incompleteCount}구역(잔여 ${result.remainingPcs}대) 재촉 문구가 클립보드에 복사되었습니다.`
      );
    } else {
      onNotify?.(
        '브라우저 클립보드 복사가 차단되었습니다. 권한을 허용한 뒤 다시 시도해 주세요.',
        'error'
      );
    }
  };

  if (loading) {
    return (
      <div className="w-full min-w-0 space-y-2.5 sm:space-y-3">
        <div className="w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="px-3.5 py-2 sm:px-4 sm:py-2.5 space-y-1.5 animate-pulse">
                <div className="h-3 w-16 bg-slate-200 rounded" />
                <div className="h-6 w-14 bg-slate-200 rounded" />
                <div className="h-2.5 w-20 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200/80 px-3.5 sm:px-4 py-1.5 bg-slate-50/70">
            <div className="h-2 w-full bg-slate-200 rounded-full animate-pulse" />
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 animate-pulse">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-16 w-full bg-slate-100 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const incompleteZoneCount = Math.max(0, zones.length - overall.completedZones);

  return (
    <div className="w-full min-w-0 space-y-2.5 sm:space-y-3">
      {/* 1. Overall Student Network Summary KPI (Unified 4-Column Spec with Teacher Tab) */}
      <section
        aria-label="분기별 학생망 전체 요약"
        className="w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
          <div className="px-3.5 py-2 sm:px-4 sm:py-2 rounded-tl-[15px]">
            <div className="flex items-center justify-between gap-1.5 leading-tight">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full shrink-0 bg-[#059669]" aria-hidden="true" />
                전체 학생망 PC
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span
                className={`num-tabular text-xl sm:text-2xl font-extrabold leading-none ${
                  overall.totalPcs === 0 ? 'text-[#334155]' : 'text-slate-900'
                }`}
              >
                {overall.totalPcs}
              </span>
              <span className="text-xs font-bold text-slate-600">대</span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-slate-500 leading-tight truncate num-tabular">
              {quarter} · 실무사 {staffSummaries.length}명
            </p>
          </div>

          <div className="px-3.5 py-2 sm:px-4 sm:py-2 rounded-tr-[15px] lg:rounded-tr-none">
            <div className="flex items-center justify-between gap-1.5 leading-tight">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full shrink-0 bg-emerald-500" aria-hidden="true" />
                점검 완료
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span
                className={`num-tabular text-xl sm:text-2xl font-extrabold leading-none ${
                  overall.checkedPcs === 0 ? 'text-[#334155]' : 'text-emerald-600'
                }`}
              >
                {overall.checkedPcs}
              </span>
              <span className="text-xs font-bold text-slate-600">대</span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-slate-500 leading-tight truncate num-tabular">
              대상 대비 {overall.pct.toFixed(1)}%
            </p>
          </div>

          <div className="px-3.5 py-2 sm:px-4 sm:py-2">
            <div className="flex items-center justify-between gap-1.5 leading-tight">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full shrink-0 bg-rose-500" aria-hidden="true" />
                잔여 점검
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span
                className={`num-tabular text-xl sm:text-2xl font-extrabold leading-none ${
                  overall.remainingPcs === 0 ? 'text-[#334155]' : 'text-rose-600'
                }`}
              >
                {overall.remainingPcs}
              </span>
              <span className="text-xs font-bold text-slate-600">대</span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-slate-500 leading-tight truncate num-tabular">
              {overall.incompleteStaffCount > 0
                ? `미완료 담당자 ${overall.incompleteStaffCount}명`
                : '전 구역 점검 완료'}
            </p>
          </div>

          <div className="px-3.5 py-2 sm:px-4 sm:py-2 lg:rounded-tr-[15px]">
            <div className="flex items-center justify-between gap-1.5 leading-tight">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full shrink-0 bg-[#0D9488]" aria-hidden="true" />
                기준 구역
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span
                className={`num-tabular text-xl sm:text-2xl font-extrabold leading-none ${
                  zones.length === 0 ? 'text-[#334155]' : 'text-[#0D9488]'
                }`}
              >
                {zones.length}
              </span>
              <span className="text-xs font-bold text-slate-600">곳</span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-slate-500 leading-tight truncate num-tabular">
              완료 {overall.completedZones}곳 · 미완료 {incompleteZoneCount}곳
            </p>
          </div>
        </div>

        {/* Overall Progress Bar Strip (Unified Spec with Teacher Tab) */}
        <div className="border-t border-slate-200/80 bg-slate-50/80 px-3.5 sm:px-4 py-1.5 sm:py-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1">
            <div className="flex flex-wrap items-center gap-2 text-slate-800 font-bold">
              <span>분기 이행 진행률</span>
              <span
                className={`num-tabular text-[13px] font-extrabold ${
                  overall.pct === 0 ? 'text-[#334155]' : 'text-[#059669]'
                }`}
              >
                {overall.pct.toFixed(1)}%
              </span>
              <span className="text-slate-300" aria-hidden="true">
                |
              </span>
              <span className="num-tabular font-bold text-slate-700">
                {overall.checkedPcs} / {overall.totalPcs}대 완료
              </span>
            </div>
            <div className="hidden sm:flex flex-wrap items-center gap-2 text-xs font-bold num-tabular">
              <span className={overall.checkedPcs === 0 ? 'text-[#334155]' : 'text-emerald-700'}>
                점검완료 {overall.checkedPcs}대
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className={overall.remainingPcs === 0 ? 'text-[#334155]' : 'text-rose-700'}>
                잔여 {overall.remainingPcs}대
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-700">
                완료 구역 {overall.completedZones}/{zones.length}곳
              </span>
            </div>
          </div>
          <div
            className="h-2 w-full rounded-full bg-slate-200 overflow-hidden flex"
            role="progressbar"
            aria-valuenow={Math.round(overall.pct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="분기별 학생망 전체 진행률"
          >
            <div
              className="h-full bg-gradient-to-r from-[#059669] to-[#0D9488] transition-all duration-300"
              style={{ width: `${Math.min(100, overall.pct)}%` }}
            />
          </div>
        </div>
      </section>

      {/* 2. Per-Staff Summary Cards Grid (Fixed) */}
      {staffSummaries.length > 0 && (
        <section aria-label="담당 실무사별 진행 현황" className="shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <h2 className="text-xs sm:text-sm font-extrabold text-slate-800 num-tabular">
              실무사별 담당 구역 및 진행 현황 ({staffSummaries.length}명)
            </h2>
            <span className="hidden sm:inline text-xs font-medium text-slate-600">
              카드를 클릭하면 해당 실무사 담당 구역만 빠르게 필터링됩니다.
            </span>
          </div>
          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:gap-2.5 sm:overflow-x-visible">
            {staffSummaries.map((staff) => {
              const active = selectedStaff === staff.name;
              const isDone =
                staff.remainingCount === 0 &&
                staff.totalCount > 0 &&
                staff.completedZoneCount >= staff.zoneCount;
              const isCopied = copiedStaffName === staff.name;
              return (
                <div
                  key={staff.name}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    setSelectedStaff((curr) => (curr === staff.name ? '전체' : staff.name))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedStaff((curr) => (curr === staff.name ? '전체' : staff.name));
                    }
                  }}
                  className={`min-w-[210px] sm:min-w-0 shrink-0 sm:shrink text-left rounded-xl border p-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669] ${
                    active
                      ? 'border-[#059669] bg-emerald-50/85 ring-2 ring-[#059669]/25 shadow-sm'
                      : 'border-slate-200/90 bg-white hover:border-emerald-300 hover:bg-emerald-50/35 shadow-xs'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-extrabold text-slate-900 truncate">
                        {staff.name}
                      </span>
                      {!isDone && (
                        <span className="inline-flex items-center rounded-full bg-rose-100 px-1.5 py-0.5 num-tabular text-[11px] font-extrabold text-rose-700 shrink-0">
                          -{staff.remainingCount}
                        </span>
                      )}
                    </div>

                    {isDone ? (
                      <span
                        aria-disabled="true"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-100/90 px-2 py-1 text-[11px] font-extrabold text-emerald-800 whitespace-nowrap shrink-0 select-none"
                      >
                        <Check className="w-3 h-3 shrink-0" />
                        완료됨
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyStaffNotice(staff.name);
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isCopied
                            ? 'border-emerald-300 bg-emerald-600 text-white'
                            : 'border-emerald-300 bg-emerald-50/90 text-emerald-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-600'
                        }`}
                        title={`${staff.name} 선생님 미완료 구역 쿨메신저 재촉 문구 복사`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3 h-3 shrink-0" />
                            복사됨
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="w-3 h-3 shrink-0" />
                            재촉 문구 복사
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="mt-2 flex items-baseline justify-between num-tabular">
                    <span className="text-sm font-extrabold text-slate-900">
                      {staff.checkedCount}
                      <span className="text-slate-400 font-bold mx-0.5">/</span>
                      {staff.totalCount}
                      <span className="text-[11px] font-bold text-slate-600 ml-0.5">대</span>
                    </span>
                    <span
                      className={`text-xs font-extrabold ${
                        staff.pct === 0
                          ? 'text-[#334155]'
                          : isDone
                            ? 'text-[#059669]'
                            : 'text-[#0D9488]'
                      }`}
                    >
                      {Math.round(staff.pct)}%
                    </span>
                  </div>

                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        isDone ? 'bg-[#059669]' : 'bg-[#0D9488]'
                      }`}
                      style={{ width: `${Math.min(100, staff.pct)}%` }}
                    />
                  </div>

                  <div className="mt-1 text-[11px] font-semibold text-slate-600 num-tabular truncate">
                    {staff.completedZoneCount}/{staff.zoneCount}구역 완료
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Dynamic Staff Filter Toolbar & Quick-Check Zone List */}
      <section className="w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 rounded-t-2xl bg-white">
          {/* Dynamic Staff Filter Segmented Controls */}
          <div
            className="flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl border border-slate-200/80 overflow-x-auto max-w-full"
            role="tablist"
            aria-label="담당 실무사 필터"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedStaff === '전체'}
              onClick={() => setSelectedStaff('전체')}
              className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                selectedStaff === '전체'
                  ? 'bg-[#059669] text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-white/75'
              }`}
            >
              <span>전체</span>
              <span
                className={`inline-flex items-center justify-center min-w-[24px] rounded-full px-2 py-0.5 text-xs font-extrabold num-tabular ${
                  selectedStaff === '전체'
                    ? 'bg-white/20 text-white'
                    : zones.length === 0
                      ? 'bg-slate-200 text-[#334155]'
                      : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {zones.length}
              </span>
            </button>

            {staffSummaries.map((staff) => {
              const active = selectedStaff === staff.name;
              return (
                <button
                  key={staff.name}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedStaff(staff.name)}
                  className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#059669] text-white shadow-sm'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/75'
                  }`}
                >
                  <span>{staff.name}</span>
                  <span
                    className={`inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-extrabold num-tabular ${
                      active
                        ? 'bg-white/20 text-white'
                        : staff.remainingCount === 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {staff.remainingCount === 0 ? '완료' : `${staff.remainingCount}대`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Controls: Incomplete Only Toggle & Refresh */}
          <div className="flex items-center gap-2.5 shrink-0">
            <label className="inline-flex items-center gap-2.5 min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 cursor-pointer select-none whitespace-nowrap hover:bg-slate-50">
              <input
                type="checkbox"
                checked={onlyIncomplete}
                onChange={(e) => setOnlyIncomplete(e.target.checked)}
                className="h-4.5 w-4.5 rounded border-slate-400 text-[#059669] focus:ring-[#059669] cursor-pointer"
              />
              <span>미완료 구역만 보기</span>
            </label>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
              title="학생망 데이터 새로고침"
              aria-label="학생망 데이터 새로고침"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Zone Quick-Check Rows — Unified Scroll */}
        <div ref={scrollContainerRef} className="w-full min-w-0">
        {filteredZones.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <p className="text-base font-bold text-slate-900">
              {zones.length === 0
                ? `${quarter} 분기 학생망 점검 기록이 아직 없습니다.`
                : '선택한 조건에 해당하는 구역이 없습니다.'}
            </p>
            <p className="text-sm text-slate-600">
              {zones.length === 0
                ? '새 분기 점검을 시작하려면 상단 [기준 명단 관리] → [분기 학생망]에서 이번 분기 구역을 생성해 주세요.'
                : '다른 실무사를 선택하거나 미완료 구역 필터를 해제해 보세요.'}
            </p>
            {zones.length === 0 ? (
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onRefresh}
                  className="inline-flex items-center gap-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  다시 불러오기
                </button>
                {onOpenRoster && (
                  <button
                    type="button"
                    onClick={onOpenRoster}
                    className="inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-[#059669] px-4 py-2 text-sm font-bold text-white hover:bg-[#047857] transition-colors cursor-pointer"
                  >
                    기준 명단 관리 열기
                  </button>
                )}
              </div>
            ) : (
              (selectedStaff !== '전체' || onlyIncomplete) && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStaff('전체');
                      setOnlyIncomplete(false);
                    }}
                    className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    필터 초기화
                  </button>
                </div>
              )
            )}
          </div>
        ) : (
          <div>
            {/* Sticky Desktop Column Header */}
            <div className="hidden lg:flex sticky top-0 z-10 items-center gap-4 px-5 py-2.5 bg-[#F1F5F9] shadow-[inset_0_-2px_0_0_#e2e8f0] text-[13px] font-bold text-[#1E293B]">
              <div className="lg:w-[270px] xl:w-[300px] shrink-0">구역 · 담당 실무사 · 진행률</div>
              <div className="w-[266px] shrink-0">점검 대수 입력 · 완료 처리</div>
              <div className="flex-1 min-w-0">현장 메모 · 저장</div>
            </div>
            <div className="divide-y divide-slate-200/80">
            {filteredZones.map((zone) => {
              const draft = getDraft(zone);
              const saving = Boolean(savingZoneIds[zone.id]);
              const savedCompleted = getZoneCompletedCount(zone);
              const currentChecked = clampCount(draft.checkedInput, zone.totalCount);
              const remaining = Math.max(0, zone.totalCount - savedCompleted);
              const status = getZoneStatus(savedCompleted, zone.totalCount, zone.status);
              const pct =
                zone.totalCount > 0
                  ? Math.round((savedCompleted / zone.totalCount) * 100)
                  : 0;
              const isDirty =
                currentChecked !== savedCompleted ||
                draft.memo.trim() !== (zone.memo || '').trim();
              const isPresetOpen = activeMemoZoneId === zone.id;

              return (
                <div
                  key={zone.id}
                  className={`px-5 py-4.5 transition-colors ${
                    status === '완료'
                      ? 'bg-emerald-50/25 hover:bg-emerald-50/55'
                      : 'odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/45'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center gap-4 min-w-0">
                    {/* Zone Identity + Progress */}
                    <div className="lg:w-[270px] xl:w-[300px] min-w-0 shrink-0">
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="font-extrabold text-[15px] text-slate-900 truncate">
                          {zone.name}
                        </div>
                        <span
                          className={`inline-flex items-center rounded-full border-2 px-3 py-0.5 text-xs font-extrabold shrink-0 ${getStatusBadgeClass(
                            status
                          )}`}
                        >
                          {status}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-slate-600">
                        <span className="font-bold text-slate-800">{zone.assignee}</span>
                        {zone.building && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="font-medium">{zone.building}</span>
                          </>
                        )}
                        {zone.updatedAt && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="num-tabular text-xs font-semibold text-slate-500">
                              {zone.updatedAt}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center gap-2.5">
                        <div className="flex-1 h-2 rounded-full bg-slate-200/80 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-200 ${
                              status === '완료' ? 'bg-[#059669]' : 'bg-[#0D9488]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="num-tabular text-xs font-extrabold text-slate-800 shrink-0">
                          {savedCompleted}/{zone.totalCount}대
                          {remaining > 0 ? (
                            <span className="text-rose-600 ml-1">(잔여 {remaining})</span>
                          ) : null}
                        </span>
                      </div>
                    </div>

                    {/* Quick Count Controls (- / direct input / + / Complete All) */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="inline-flex items-center min-h-[42px] rounded-xl border border-slate-300 bg-white overflow-hidden shadow-2xs">
                        <button
                          type="button"
                          disabled={saving || currentChecked <= 0}
                          onClick={() => handleStepCount(zone, -1)}
                          className="h-[42px] px-3 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer transition-colors"
                          aria-label={`${zone.name} 완료 대수 1 감소`}
                        >
                          <Minus className="w-4 h-4" />
                        </button>

                        <div className="flex items-center border-x border-slate-200 bg-slate-50 px-2 h-[42px]">
                          <input
                            type="number"
                            min={0}
                            max={zone.totalCount}
                            value={draft.checkedInput}
                            disabled={saving}
                            onChange={(e) =>
                              updateDraft(zone.id, { checkedInput: e.target.value })
                            }
                            onBlur={() => {
                              const clamped = clampCount(draft.checkedInput, zone.totalCount);
                              updateDraft(zone.id, { checkedInput: String(clamped) });
                              if (clamped !== savedCompleted) {
                                onUpdateZone(zone, {
                                  checkedCount: clamped,
                                  memo: draft.memo.trim(),
                                });
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveDraft(zone);
                              }
                            }}
                            aria-label={`${zone.name} 완료 대수 직접 입력`}
                            className="w-13 bg-transparent py-1 text-center num-tabular text-[15px] font-extrabold text-slate-900 focus:outline-none"
                          />
                          <span className="pr-1 num-tabular text-sm font-bold text-slate-600 select-none">
                            /{zone.totalCount}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={saving || currentChecked >= zone.totalCount}
                          onClick={() => handleStepCount(zone, 1)}
                          className="h-[42px] px-3 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer transition-colors"
                          aria-label={`${zone.name} 완료 대수 1 증가`}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={saving || status === '완료'}
                        onClick={() => handleCompleteAll(zone)}
                        className={`inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          status === '완료'
                            ? 'border-2 border-emerald-300 bg-emerald-50 text-emerald-800 cursor-default'
                            : 'bg-[#059669] text-white hover:bg-[#047857] shadow-xs disabled:opacity-50'
                        }`}
                      >
                        {status === '완료' ? (
                          <>
                            <Check className="w-4 h-4" />
                            완료됨
                          </>
                        ) : (
                          <>
                            <CheckCheck className="w-4 h-4" />
                            전체 완료
                          </>
                        )}
                      </button>
                    </div>

                    {/* Field Memo Input & Save */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={draft.memo}
                          disabled={saving}
                          onFocus={() => setActiveMemoZoneId(zone.id)}
                          onChange={(e) =>
                            updateDraft(zone.id, { memo: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveDraft(zone);
                            }
                          }}
                          placeholder="현장 메모 입력 (예: 부팅 불가, OS 업데이트 중)"
                          aria-label={`${zone.name} 현장 메모`}
                          className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/20 focus:outline-none transition-colors"
                        />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleSaveDraft(zone)}
                          className={`inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                            isDirty
                              ? 'bg-[#059669] text-white hover:bg-[#047857] shadow-xs'
                              : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <Save className="w-4 h-4" />
                          {saving ? '저장 중' : '저장'}
                        </button>
                      </div>

                      {/* Quick Field Memo Presets on Focus */}
                      {isPresetOpen && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-600 mr-1">
                            빠른 메모:
                          </span>
                          {STUDENT_MEMO_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handleAppendMemoPreset(zone, preset);
                              }}
                              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
                            >
                              + {preset}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-t border-slate-200 bg-slate-50/80 rounded-b-2xl text-xs sm:text-sm text-slate-600">
          <span className="num-tabular font-bold text-slate-800">
            표시 {filteredZones.length}개 구역 / 전체 {zones.length}개 구역
          </span>
          <span className="hidden sm:inline text-xs font-medium text-slate-600">
            완료 대수가 배정 대수와 같아지면 자동으로 &lsquo;완료&rsquo; 상태로 전환됩니다.
          </span>
        </div>
      </section>
    </div>
  );
};
