import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  ClipboardCopy,
  FileSpreadsheet,
  Minus,
  Plus,
  RefreshCw,
  Save,
  Users,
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
  onOpenReport?: () => void;
  onCopyAllNotice?: () => void;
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
  return Math.max(
    0,
    Math.min(total > 0 ? total : Number.MAX_SAFE_INTEGER, Math.round(numeric))
  );
}

function getZoneStatus(
  checked: number,
  total: number,
  rawStatus?: StudentZoneStatus
): StudentZoneStatus {
  if (total > 0 && checked >= total) return '완료';
  if (checked > 0) return '진행중';
  if (rawStatus === '완료' && total === 0) return '완료';
  return '미점검';
}

function getStatusBadgeClass(status: StudentZoneStatus): string {
  switch (status) {
    case '완료':
      return 'bg-emerald-100/80 text-emerald-800 border-emerald-200';
    case '진행중':
      return 'bg-amber-50 text-amber-800 border-amber-300';
    case '미점검':
      return 'bg-rose-50 text-rose-700 border-rose-200';
  }
}

export const StudentNetworkTab: React.FC<StudentNetworkTabProps> = ({
  quarter,
  zones,
  loading,
  savingZoneIds,
  onUpdateZone,
  onOpenRoster,
  onOpenReport,
  onCopyAllNotice,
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

  // Dynamically extract unique staff summaries from current zones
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

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        pct:
          item.totalCount > 0
            ? Math.round((item.checkedCount / item.totalCount) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => {
        if (a.name === '미배정' && b.name !== '미배정') return 1;
        if (b.name === '미배정' && a.name !== '미배정') return -1;
        return a.name.localeCompare(b.name, 'ko');
      });
  }, [zones]);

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
    return zones
      .filter((z) => {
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
      })
      .sort((a, b) => {
        const staffA = (a.assignee || '미배정').trim();
        const staffB = (b.assignee || '미배정').trim();
        if (staffA !== staffB) {
          if (staffA === '미배정') return 1;
          if (staffB === '미배정') return -1;
          return staffA.localeCompare(staffB, 'ko');
        }
        const zoneA = (a.name || '').trim();
        const zoneB = (b.name || '').trim();
        return zoneA.localeCompare(zoneB, 'ko', { numeric: true });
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
      <div className="w-full min-w-0 space-y-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 animate-pulse space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="h-5 w-52 bg-slate-200 rounded" />
            <div className="flex gap-2">
              <div className="h-8 w-24 bg-slate-100 rounded-lg" />
              <div className="h-8 w-36 bg-slate-200 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 space-y-2">
              <div className="h-10 w-28 bg-slate-200 rounded" />
              <div className="h-3 w-full bg-slate-200 rounded-full" />
            </div>
            <div className="lg:col-span-7 grid grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="h-3 w-16 bg-slate-100 rounded" />
                  <div className="h-7 w-20 bg-slate-200 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-[78px] rounded-xl border border-slate-200 bg-white p-2.5 animate-pulse" />
          ))}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 animate-pulse">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-10 w-full bg-slate-100 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-3">
      {/* 1. Unified Hero Summary Bar (Single Compact Card) */}
      <section
        aria-label="분기별 학생망 통합 요약"
        className="w-full min-w-0 rounded-xl border border-slate-200/95 bg-white shadow-2xs overflow-hidden"
      >
        {/* Top Context Strip: Title + Clear Action Button Hierarchy */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-2.5 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="font-display text-[15px] sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
              실습실 · 학생망 PC 보안점검
            </h1>
            <span className="num-tabular text-xs font-bold text-[#059669] whitespace-nowrap shrink-0">
              {quarter}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenRoster && (
              <button
                type="button"
                onClick={onOpenRoster}
                className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-[13px] font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                기준 관리
              </button>
            )}
            {onOpenReport && (
              <button
                type="button"
                onClick={onOpenReport}
                className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-[13px] font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="교육청·결재 보고용 증빙 요약표 미리보기 및 엑셀/PDF 출력"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                증빙 요약표
              </button>
            )}
            {onCopyAllNotice && (
              <button
                type="button"
                onClick={onCopyAllNotice}
                className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 rounded-lg bg-[#059669] px-3.5 text-xs sm:text-[13px] font-bold text-white hover:bg-[#047857] shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ClipboardCopy className="w-3.5 h-3.5 shrink-0" />
                쿨메신저 전체 재촉 복사
              </button>
            )}
          </div>
        </div>

        {/* Unified Hero Metrics Row */}
        <div className="px-4 sm:px-5 py-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-center">
          {/* Left Hero Anchor: Overall Completion Rate + Thick Progress Bar */}
          <div className="lg:col-span-5 min-w-0 space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <span
                  className={`num-tabular text-3xl sm:text-4xl font-extrabold tracking-tight leading-none ${
                    overall.pct === 0
                      ? 'text-slate-700'
                      : overall.pct >= 100
                        ? 'text-[#059669]'
                        : 'text-slate-900'
                  }`}
                >
                  {overall.pct.toFixed(1)}%
                </span>
                <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                  전체 이행률
                </span>
              </div>
              <span className="num-tabular text-xs sm:text-[13px] font-bold text-slate-700 whitespace-nowrap">
                <strong className="text-slate-900">{overall.checkedPcs}</strong> / {overall.totalPcs}대 완료
              </span>
            </div>

            <div
              className="h-3 w-full rounded-full bg-slate-200/90 overflow-hidden"
              role="progressbar"
              aria-valuenow={Math.round(overall.pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="분기별 학생망 전체 진행률"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  overall.pct >= 100
                    ? 'bg-[#059669]'
                    : 'bg-gradient-to-r from-[#059669] to-[#0D9488]'
                }`}
                style={{ width: `${Math.min(100, overall.pct)}%` }}
              />
            </div>
          </div>

          {/* Right 3 Compact KPIs separated by vertical hairline dividers */}
          <div className="lg:col-span-7 grid grid-cols-3 divide-x divide-slate-200 lg:border-l lg:border-slate-200 lg:pl-6">
            <div className="pr-3 sm:pr-4">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 whitespace-nowrap">
                잔여 점검
              </div>
              <div className="mt-1 flex items-baseline gap-1 num-tabular">
                <span
                  className={`text-xl sm:text-2xl font-extrabold leading-none ${
                    overall.remainingPcs > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {overall.remainingPcs}
                </span>
                <span
                  className={`text-xs font-bold ${
                    overall.remainingPcs > 0 ? 'text-rose-600/80' : 'text-slate-500'
                  }`}
                >
                  대
                </span>
              </div>
            </div>

            <div className="px-3 sm:px-5">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 whitespace-nowrap">
                완료 구역
              </div>
              <div className="mt-1 flex items-baseline gap-1 num-tabular">
                <span className="text-xl sm:text-2xl font-extrabold leading-none text-slate-900">
                  {overall.completedZones}
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-500">
                  / {zones.length}곳
                </span>
              </div>
            </div>

            <div className="pl-3 sm:pl-5">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 whitespace-nowrap">
                미완료 담당자
              </div>
              <div className="mt-1 flex items-baseline gap-1 num-tabular">
                <span
                  className={`text-xl sm:text-2xl font-extrabold leading-none ${
                    overall.incompleteStaffCount > 0 ? 'text-amber-600' : 'text-emerald-600'
                  }`}
                >
                  {overall.incompleteStaffCount}
                </span>
                <span className="text-xs font-bold text-slate-500">명</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Integrated Staff Filter Mini-Cards (6-col desktop grid, no duplicate pill bar) */}
      {staffSummaries.length > 0 && (
        <section aria-label="담당 실무사별 필터 및 진행 현황" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2 text-xs sm:text-[13px] min-w-0">
              <h2 className="font-extrabold text-slate-800 whitespace-nowrap">
                담당 실무사 필터 ({staffSummaries.length}명)
              </h2>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-medium text-slate-500 hidden sm:inline truncate">
                {selectedStaff === '전체'
                  ? '카드를 클릭하면 해당 실무사 구역만 표시됩니다'
                  : `${selectedStaff} 담당 구역만 표시 중 (다시 클릭 시 전체 보기)`}
              </span>
            </div>

            {/* Header Right Controls: [전체 N구역 보기] toggle + [미완료 구역만 보기] switch + refresh */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedStaff('전체')}
                aria-pressed={selectedStaff === '전체'}
                className={`inline-flex items-center justify-center h-8 rounded-lg px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer num-tabular ${
                  selectedStaff === '전체'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                전체 {zones.length}구역 보기
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={onlyIncomplete}
                onClick={() => setOnlyIncomplete((prev) => !prev)}
                className={`inline-flex items-center gap-2 h-8 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  onlyIncomplete
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                    onlyIncomplete ? 'bg-rose-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                      onlyIncomplete ? 'translate-x-3.5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
                <span>미완료 구역만 보기</span>
              </button>

              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
                title="학생망 데이터 새로고침"
                aria-label="학생망 데이터 새로고침"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* 6-Column Slim Mini Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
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
                  aria-pressed={active}
                  onClick={() =>
                    setSelectedStaff((curr) => (curr === staff.name ? '전체' : staff.name))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedStaff((curr) => (curr === staff.name ? '전체' : staff.name));
                    }
                  }}
                  className={`group rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669] ${
                    active
                      ? 'border-2 border-[#059669] bg-emerald-50/90 shadow-xs'
                      : 'border-slate-200/95 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  {/* Row 1: Staff Name + Tiny Copy Icon Button */}
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`text-[13px] font-extrabold truncate ${
                        active ? 'text-emerald-950' : 'text-slate-900'
                      }`}
                    >
                      {staff.name}
                    </span>

                    {isDone ? (
                      <span
                        title="담당 구역 전원 완료"
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-700 whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3 h-3 shrink-0" />
                        완료
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyStaffNotice(staff.name);
                        }}
                        title={`${staff.name} 선생님 미완료 구역 쿨메신저 재촉 문구 복사`}
                        aria-label={`${staff.name} 선생님 재촉 문구 복사`}
                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isCopied
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-500 hover:bg-emerald-600 hover:text-white'
                        }`}
                      >
                        {isCopied ? (
                          <Check className="w-3 h-3 shrink-0" />
                        ) : (
                          <ClipboardCopy className="w-3 h-3 shrink-0" />
                        )}
                        <span>{isCopied ? '복사됨' : '재촉'}</span>
                      </button>
                    )}
                  </div>

                  {/* Row 2: Completion % + Completed/Total PCs */}
                  <div className="mt-2 flex items-baseline justify-between gap-1 num-tabular">
                    <span
                      className={`text-base font-extrabold leading-none ${
                        isDone
                          ? 'text-[#059669]'
                          : staff.pct === 0
                            ? 'text-rose-600'
                            : 'text-slate-900'
                      }`}
                    >
                      {Math.round(staff.pct)}%
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                      {staff.checkedCount}/{staff.totalCount}대
                    </span>
                  </div>

                  {/* Row 3: Slim Progress Bar */}
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200/85 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isDone
                          ? 'bg-[#059669]'
                          : staff.pct === 0
                            ? 'bg-rose-400'
                            : 'bg-[#0D9488]'
                      }`}
                      style={{ width: `${Math.min(100, staff.pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. High-Density 1-Line Zone Table */}
      <section className="w-full min-w-0 rounded-xl border border-slate-200/95 bg-white shadow-2xs overflow-hidden">
        <div ref={scrollContainerRef} className="w-full min-w-0">
          {filteredZones.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2.5">
              <p className="text-sm font-bold text-slate-900">
                {zones.length === 0
                  ? `${quarter} 분기 학생망 점검 기록이 아직 없습니다.`
                  : '선택한 조건에 해당하는 구역이 없습니다.'}
              </p>
              <p className="text-xs text-slate-500">
                {zones.length === 0
                  ? '새 분기 점검을 시작하려면 상단 [기준 관리]에서 이번 분기 구역을 생성해 주세요.'
                  : '다른 실무사를 선택하거나 미완료 구역만 보기 스위치를 해제해 보세요.'}
              </p>
              {zones.length === 0 ? (
                <div className="pt-1.5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    다시 불러오기
                  </button>
                  {onOpenRoster && (
                    <button
                      type="button"
                      onClick={onOpenRoster}
                      className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#059669] px-3.5 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
                    >
                      기준 관리 열기
                    </button>
                  )}
                </div>
              ) : (
                (selectedStaff !== '전체' || onlyIncomplete) && (
                  <div className="pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStaff('전체');
                        setOnlyIncomplete(false);
                      }}
                      className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      필터 초기화
                    </button>
                  </div>
                )
              )}
            </div>
          ) : (
            <>
              {/* Desktop High-Density 1-Line Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 z-10 bg-[#F1F5F9] border-b border-slate-200 text-[12px] font-bold text-slate-700">
                    <tr>
                      <th className="w-[74px] pl-4 pr-2 py-2.5 whitespace-nowrap">상태</th>
                      <th className="min-w-[165px] px-2.5 py-2.5 whitespace-nowrap">구역명</th>
                      <th className="w-[82px] px-2.5 py-2.5 whitespace-nowrap">담당 실무사</th>
                      <th className="w-[175px] px-2.5 py-2.5 whitespace-nowrap">진행률</th>
                      <th className="w-[228px] px-2.5 py-2.5 whitespace-nowrap">대수 조절 · 완료</th>
                      <th className="min-w-[240px] pl-2.5 pr-4 py-2.5 whitespace-nowrap">현장 메모 · 저장</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[13px]">
                    {filteredZones.map((zone) => {
                      const draft = getDraft(zone);
                      const saving = Boolean(savingZoneIds[zone.id]);
                      const savedCompleted = getZoneCompletedCount(zone);
                      const currentChecked = clampCount(draft.checkedInput, zone.totalCount);
                      const remaining = Math.max(0, zone.totalCount - savedCompleted);
                      const status = getZoneStatus(savedCompleted, zone.totalCount, zone.status);
                      const isDone = status === '완료';
                      const pct =
                        zone.totalCount > 0
                          ? Math.round((savedCompleted / zone.totalCount) * 100)
                          : 0;
                      const isDirty =
                        currentChecked !== savedCompleted ||
                        draft.memo.trim() !== (zone.memo || '').trim();
                      const isPresetOpen = activeMemoZoneId === zone.id;

                      return (
                        <React.Fragment key={zone.id}>
                          <tr
                            className={`transition-all ${
                              isDone
                                ? 'bg-slate-50/90 opacity-60 hover:opacity-100 focus-within:opacity-100'
                                : 'bg-white hover:bg-emerald-50/35'
                            }`}
                          >
                            {/* 1. Status */}
                            <td className="pl-4 pr-2 py-2 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center justify-center min-w-[48px] rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${getStatusBadgeClass(
                                  status
                                )}`}
                              >
                                {status}
                              </span>
                            </td>

                            {/* 2. Zone Name */}
                            <td className="px-2.5 py-2 max-w-[220px]">
                              <div
                                className={`font-bold truncate ${
                                  isDone ? 'text-slate-600' : 'text-slate-900'
                                }`}
                                title={
                                  zone.building ? `${zone.name} (${zone.building})` : zone.name
                                }
                              >
                                {zone.name}
                              </div>
                              {zone.building && (
                                <div className="text-[11px] font-medium text-slate-400 truncate leading-tight">
                                  {zone.building}
                                </div>
                              )}
                            </td>

                            {/* 3. Assignee */}
                            <td className="px-2.5 py-2 whitespace-nowrap">
                              <span
                                className={`text-xs font-bold ${
                                  isDone ? 'text-slate-500' : 'text-slate-700'
                                }`}
                              >
                                {zone.assignee || '미배정'}
                              </span>
                            </td>

                            {/* 4. Progress Bar + Completed/Total */}
                            <td className="px-2.5 py-2 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <div className="w-16 xl:w-20 h-1.5 rounded-full bg-slate-200/90 overflow-hidden shrink-0">
                                  <div
                                    className={`h-full rounded-full transition-all duration-200 ${
                                      isDone
                                        ? 'bg-emerald-500'
                                        : status === '진행중'
                                          ? 'bg-amber-500'
                                          : 'bg-rose-400'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="num-tabular text-xs font-bold text-slate-800">
                                  {savedCompleted}/{zone.totalCount}대
                                  {remaining > 0 && (
                                    <span className="ml-1 text-[11px] font-semibold text-rose-600">
                                      (-{remaining})
                                    </span>
                                  )}
                                </span>
                              </div>
                            </td>

                            {/* 5. Compact Count Stepper & Complete Button */}
                            <td className="px-2.5 py-2 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <div className="inline-flex items-center h-8 rounded-lg border border-slate-300 bg-white overflow-hidden">
                                  <button
                                    type="button"
                                    disabled={saving || currentChecked <= 0}
                                    onClick={() => handleStepCount(zone, -1)}
                                    className="h-8 w-7 inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer transition-colors"
                                    aria-label={`${zone.name} 완료 대수 1 감소`}
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>

                                  <div className="flex items-center border-x border-slate-200 bg-slate-50/70 px-1.5 h-8">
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
                                        const clamped = clampCount(
                                          draft.checkedInput,
                                          zone.totalCount
                                        );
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
                                      aria-label={`${zone.name} 완료 대수 입력`}
                                      className="w-9 bg-transparent text-center num-tabular text-xs font-extrabold text-slate-900 focus:outline-none"
                                    />
                                    <span className="num-tabular text-[11px] font-semibold text-slate-500 select-none">
                                      /{zone.totalCount}
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    disabled={saving || currentChecked >= zone.totalCount}
                                    onClick={() => handleStepCount(zone, 1)}
                                    className="h-8 w-7 inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer transition-colors"
                                    aria-label={`${zone.name} 완료 대수 1 증가`}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  disabled={saving || isDone}
                                  onClick={() => handleCompleteAll(zone)}
                                  className={`inline-flex items-center justify-center gap-1 h-8 rounded-lg px-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                    isDone
                                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 cursor-default'
                                      : 'bg-[#059669] text-white hover:bg-[#047857] disabled:opacity-50'
                                  }`}
                                >
                                  {isDone ? (
                                    <>
                                      <Check className="w-3.5 h-3.5" />
                                      완료
                                    </>
                                  ) : (
                                    <>
                                      <CheckCheck className="w-3.5 h-3.5" />
                                      완료
                                    </>
                                  )}
                                </button>
                              </div>
                            </td>

                            {/* 6. Memo Input & Save */}
                            <td className="pl-2.5 pr-4 py-2">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={draft.memo}
                                  disabled={saving}
                                  onFocus={() => setActiveMemoZoneId(zone.id)}
                                  onBlur={() =>
                                    setActiveMemoZoneId((curr) =>
                                      curr === zone.id ? null : curr
                                    )
                                  }
                                  onChange={(e) =>
                                    updateDraft(zone.id, { memo: e.target.value })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveDraft(zone);
                                    }
                                  }}
                                  placeholder="현장 메모 입력"
                                  aria-label={`${zone.name} 현장 메모`}
                                  className="flex-1 min-w-0 h-8 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 focus:outline-none transition-colors"
                                />
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleSaveDraft(zone)}
                                  className={`inline-flex items-center justify-center gap-1 h-8 rounded-lg px-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                                    isDirty
                                      ? 'bg-[#059669] text-white hover:bg-[#047857]'
                                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                                  }`}
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  {saving ? '저장' : '저장'}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Contextual Quick Memo Presets Row (Only shown when memo input is focused) */}
                          {isPresetOpen && (
                            <tr className="bg-emerald-50/40">
                              <td colSpan={6} className="px-4 py-1.5">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  <span className="text-[11px] font-bold text-slate-500 mr-1">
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
                                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
                                    >
                                      + {preset}
                                    </button>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Compact Mobile / Tablet List (< lg) */}
              <div className="lg:hidden divide-y divide-slate-200/80">
                {filteredZones.map((zone) => {
                  const draft = getDraft(zone);
                  const saving = Boolean(savingZoneIds[zone.id]);
                  const savedCompleted = getZoneCompletedCount(zone);
                  const currentChecked = clampCount(draft.checkedInput, zone.totalCount);
                  const status = getZoneStatus(savedCompleted, zone.totalCount, zone.status);
                  const isDone = status === '완료';
                  const pct =
                    zone.totalCount > 0
                      ? Math.round((savedCompleted / zone.totalCount) * 100)
                      : 0;
                  const isDirty =
                    currentChecked !== savedCompleted ||
                    draft.memo.trim() !== (zone.memo || '').trim();

                  return (
                    <div
                      key={zone.id}
                      className={`p-3.5 space-y-2.5 transition-opacity ${
                        isDone ? 'bg-slate-50/90 opacity-65' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-extrabold shrink-0 ${getStatusBadgeClass(
                              status
                            )}`}
                          >
                            {status}
                          </span>
                          <span className="font-extrabold text-sm text-slate-900 truncate">
                            {zone.name}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-600 shrink-0 num-tabular">
                          {zone.assignee || '미배정'} · {savedCompleted}/{zone.totalCount}대
                        </span>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isDone
                              ? 'bg-emerald-500'
                              : status === '진행중'
                                ? 'bg-amber-500'
                                : 'bg-rose-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center h-9 rounded-lg border border-slate-300 bg-white overflow-hidden">
                          <button
                            type="button"
                            disabled={saving || currentChecked <= 0}
                            onClick={() => handleStepCount(zone, -1)}
                            className="h-9 px-2.5 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            aria-label={`${zone.name} 완료 대수 1 감소`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <div className="flex items-center border-x border-slate-200 bg-slate-50 px-1.5 h-9">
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
                              aria-label={`${zone.name} 완료 대수 입력`}
                              className="w-10 bg-transparent text-center num-tabular text-xs font-extrabold text-slate-900 focus:outline-none"
                            />
                            <span className="num-tabular text-xs font-semibold text-slate-500">
                              /{zone.totalCount}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={saving || currentChecked >= zone.totalCount}
                            onClick={() => handleStepCount(zone, 1)}
                            className="h-9 px-2.5 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            aria-label={`${zone.name} 완료 대수 1 증가`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={saving || isDone}
                          onClick={() => handleCompleteAll(zone)}
                          className={`inline-flex items-center gap-1 h-9 rounded-lg px-3 text-xs font-bold whitespace-nowrap cursor-pointer ${
                            isDone
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'bg-[#059669] text-white hover:bg-[#047857]'
                          }`}
                        >
                          {isDone ? <Check className="w-3.5 h-3.5" /> : <CheckCheck className="w-3.5 h-3.5" />}
                          완료
                        </button>

                        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                          <input
                            type="text"
                            value={draft.memo}
                            disabled={saving}
                            onChange={(e) => updateDraft(zone.id, { memo: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveDraft(zone);
                              }
                            }}
                            placeholder="현장 메모 입력"
                            aria-label={`${zone.name} 현장 메모`}
                            className="flex-1 min-w-0 h-9 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs text-slate-900 focus:bg-white focus:border-[#059669] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSaveDraft(zone)}
                            className={`inline-flex items-center gap-1 h-9 rounded-lg px-3 text-xs font-bold whitespace-nowrap cursor-pointer ${
                              isDirty
                                ? 'bg-[#059669] text-white'
                                : 'border border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <Save className="w-3.5 h-3.5" />
                            저장
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Compact Footer Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-slate-200 bg-slate-50/80 text-xs text-slate-600">
          <span className="num-tabular font-bold text-slate-700">
            표시 {filteredZones.length}개 / 전체 {zones.length}개 구역
          </span>
          <span className="hidden sm:inline text-[11px] font-medium text-slate-500">
            완료된 구역은 자동으로 톤다운되어 미점검·진행중 구역에 집중할 수 있습니다.
          </span>
        </div>
      </section>
    </div>
  );
};
