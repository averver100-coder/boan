import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCheck,
  ClipboardCopy,
  ExternalLink,
  MessageSquareText,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type {
  RemindStage,
  TeacherCheckStatus,
  TeacherFetchMeta,
  TeacherRecord,
} from '../types/boan';
import { copyTextToClipboard } from '../utils/clipboard';
import { matchesAnyKoreanSearch } from '../utils/hangulSearch';
import {
  buildIndividualTeacherNotice,
  buildSsamPcUrl,
  formatRemindCountBadge,
} from '../utils/messengerHelper.js';

interface TeacherTableProps {
  teachers: TeacherRecord[];
  selectedMonth: string;
  remindStage?: RemindStage;
  fetchMeta?: TeacherFetchMeta | null;
  onChangeMonth?: (month: string) => void;
  onOpenRoster?: () => void;
  loading: boolean;
  statusFilter: '전체' | TeacherCheckStatus;
  onChangeFilter: (filter: '전체' | TeacherCheckStatus) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: (visibleIds: string[]) => void;
  onClearSelection: () => void;
  onQuickStatusChange: (teacher: TeacherRecord, nextStatus: TeacherCheckStatus) => void;
  onOpenMemoModal: (teacher: TeacherRecord, presetStatus?: TeacherCheckStatus) => void;
  onBulkComplete: () => void;
  onBulkIncomplete: () => void;
  onRefresh: () => void;
  onNotify?: (message: string, tone?: 'default' | 'error') => void;
  savingIds: Record<string, boolean>;
  bulkSaving: boolean;
  scrollContainerRef?: (el: HTMLElement | null) => void;
}

const BASE_FILTER_TABS: Array<'전체' | TeacherCheckStatus> = [
  '전체',
  '미이행',
  '이행완료',
  '제외',
];

const SORT_INCOMPLETE_STORAGE_KEY = 'boan_teacher_sort_incomplete_first';

const STATUS_SORT_PRIORITY: Record<TeacherCheckStatus, number> = {
  미이행: 0,
  확인요청: 1,
  이행완료: 2,
  제외: 3,
};

function getStatusSelectClasses(status: TeacherCheckStatus): string {
  switch (status) {
    case '이행완료':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/80';
    case '확인요청':
      return 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100/80';
    case '미이행':
      return 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100/80';
    case '제외':
      return 'border-slate-300 bg-slate-100 text-[#334155] hover:bg-slate-200/70';
  }
}

function getFilterTabActiveClass(tab: '전체' | TeacherCheckStatus): string {
  switch (tab) {
    case '미이행':
      return 'bg-rose-600 text-white shadow-sm';
    case '확인요청':
      return 'bg-amber-500 text-white shadow-sm';
    case '이행완료':
      return 'bg-emerald-600 text-white shadow-sm';
    case '제외':
      return 'bg-slate-700 text-white shadow-sm';
    default:
      return 'bg-[#2563EB] text-white shadow-sm';
  }
}

function getFilterCountClass(
  tab: '전체' | TeacherCheckStatus,
  count: number,
  active: boolean
): string {
  if (active) {
    return 'bg-white/20 text-white';
  }
  if (count === 0) {
    return 'bg-slate-200/80 text-[#334155]';
  }
  switch (tab) {
    case '미이행':
      return 'bg-rose-100 text-rose-700';
    case '확인요청':
      return 'bg-amber-100 text-amber-800';
    case '이행완료':
      return 'bg-emerald-100 text-emerald-700';
    case '제외':
      return 'bg-indigo-100 text-indigo-700';
    default:
      return 'bg-blue-100 text-[#2563EB]';
  }
}

function isIncompleteOrUnder100Teacher(teacher: TeacherRecord): boolean {
  if (teacher.status === '미이행') return true;
  if (teacher.status === '이행완료' || teacher.status === '제외') return false;
  return /미달|점/.test(teacher.memo || '');
}

function extractNumericScoreFromMemo(memo?: string): number | null {
  const match = String(memo || '').match(/(\d{1,3})\s*점/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n >= 0 && n < 100 ? n : null;
}

export const TeacherTable: React.FC<TeacherTableProps> = ({
  teachers,
  selectedMonth,
  remindStage = 'first',
  fetchMeta,
  onChangeMonth,
  onOpenRoster,
  loading,
  statusFilter,
  onChangeFilter,
  searchQuery,
  onChangeSearch,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onClearSelection,
  onQuickStatusChange,
  onOpenMemoModal,
  onBulkComplete,
  onBulkIncomplete,
  onRefresh,
  onNotify,
  savingIds,
  bulkSaving,
  scrollContainerRef,
}) => {
  const counts = useMemo(() => {
    const map: Record<'전체' | TeacherCheckStatus, number> = {
      전체: teachers.length,
      미이행: 0,
      확인요청: 0,
      이행완료: 0,
      제외: 0,
    };
    teachers.forEach((t) => {
      if (map[t.status] !== undefined) {
        map[t.status] += 1;
      }
    });
    return map;
  }, [teachers]);

  const filterTabs = useMemo(() => {
    if (counts['확인요청'] > 0 || statusFilter === '확인요청') {
      return ['전체', '미이행', '확인요청', '이행완료', '제외'] as Array<
        '전체' | TeacherCheckStatus
      >;
    }
    return BASE_FILTER_TABS;
  }, [counts, statusFilter]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [sortIncompleteFirst, setSortIncompleteFirst] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(SORT_INCOMPLETE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSortIncompleteFirst = () => {
    setSortIncompleteFirst((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SORT_INCOMPLETE_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim();
    const matched = teachers.filter((t) => {
      if (statusFilter !== '전체' && t.status !== statusFilter) return false;
      if (!q) return true;
      return matchesAnyKoreanSearch(
        [t.name, t.ipAddress, t.department, t.pcInfo, t.position, t.memo],
        q
      );
    });
    if (!sortIncompleteFirst) return matched;
    return matched
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => {
        const diff =
          (STATUS_SORT_PRIORITY[a.item.status] ?? 9) -
          (STATUS_SORT_PRIORITY[b.item.status] ?? 9);
        return diff !== 0 ? diff : a.idx - b.idx;
      })
      .map(({ item }) => item);
  }, [teachers, statusFilter, searchQuery, sortIncompleteFirst]);

  const visibleIds = useMemo(() => filteredTeachers.map((t) => t.id), [filteredTeachers]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedTeachers = useMemo(
    () => teachers.filter((t) => selectedSet.has(t.id)),
    [teachers, selectedSet]
  );
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));
  const someVisibleSelected =
    visibleIds.some((id) => selectedSet.has(id)) && !allVisibleSelected;

  const [copiedNoticeTeacherId, setCopiedNoticeTeacherId] = useState<string | null>(null);

  const handleClearSearchKeepSelection = () => {
    onChangeSearch('');
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  const handleCopyIndividualNotice = async (teacher: TeacherRecord) => {
    const score = extractNumericScoreFromMemo(teacher.memo);
    const text = buildIndividualTeacherNotice({
      month: selectedMonth,
      stage: remindStage,
      target: {
        name: teacher.name,
        score,
        vulnerabilities: teacher.memo || '',
      },
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedNoticeTeacherId(teacher.id);
      setTimeout(() => {
        setCopiedNoticeTeacherId((curr) => (curr === teacher.id ? null : curr));
      }, 2000);
      onNotify?.(`${teacher.name} 선생님 개별 쿨메신저 안내문이 복사되었습니다.`);
    } else {
      onNotify?.('클립보드 복사가 차단되었습니다. 권한을 확인해 주세요.', 'error');
    }
  };

  return (
    <section className="w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white shadow-xs">
      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 rounded-t-2xl bg-white">
        {/* Segmented Status Filters */}
        <div
          className="flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl border border-slate-200/80 overflow-x-auto"
          role="tablist"
          aria-label="상태 필터"
        >
          {filterTabs.map((tab) => {
            const active = statusFilter === tab;
            const count = counts[tab];
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeFilter(tab)}
                className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? getFilterTabActiveClass(tab)
                    : 'text-slate-700 hover:text-slate-900 hover:bg-white/75'
                }`}
              >
                <span>{tab}</span>
                <span
                  className={`inline-flex items-center justify-center min-w-[24px] rounded-full px-2 py-0.5 text-xs font-extrabold num-tabular ${getFilterCountClass(
                    tab,
                    count,
                    active
                  )}`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Sort Toggle, Search & Refresh */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={sortIncompleteFirst}
            onClick={handleToggleSortIncompleteFirst}
            className={`inline-flex items-center gap-2 min-h-[42px] rounded-xl border px-3 text-xs sm:text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sortIncompleteFirst
                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100/80 shadow-2xs'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
            title="미이행 교원이 테이블 최상단에 오도록 자동 정렬"
          >
            <ArrowUpDown
              className={`w-3.5 h-3.5 shrink-0 ${
                sortIncompleteFirst ? 'text-rose-600' : 'text-slate-500'
              }`}
            />
            <span>미이행 우선</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4.5 w-8 items-center rounded-full transition-colors ${
                sortIncompleteFirst ? 'bg-rose-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                  sortIncompleteFirst ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          <div className="relative flex-1 min-w-[180px] lg:w-64 xl:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault();
                  handleClearSearchKeepSelection();
                }
              }}
              placeholder="이름(초성), 부서, IP, 메모 검색"
              aria-label="교원 검색 (초성 검색 지원)"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={handleClearSearchKeepSelection}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200/80 text-slate-600 hover:bg-slate-300 hover:text-slate-900 transition-colors cursor-pointer"
                title="검색어 초기화 (선택 유지)"
                aria-label="검색어 초기화"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearSearchKeepSelection}
              className="inline-flex items-center gap-1 min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-[13px] font-bold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="검색어 비우기 (체크한 교원 유지)"
            >
              검색 초기화
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            title="데이터 새로고침"
            aria-label="데이터 새로고침"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Contextual Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-col gap-2 px-4 sm:px-5 py-2.5 bg-blue-50 border-b border-blue-200">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5 text-sm text-blue-950">
              <span className="font-extrabold num-tabular text-[#2563EB]">
                {selectedIds.length}명 누적 선택됨
              </span>
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={handleClearSearchKeepSelection}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-bold text-[#2563EB] hover:bg-blue-100/60 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  검색어 지우고 추가 검색
                </button>
              )}
              <button
                type="button"
                onClick={onClearSelection}
                className="text-xs sm:text-sm font-bold text-blue-800 hover:text-blue-950 underline underline-offset-4 cursor-pointer"
              >
                선택 전체 해제
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkSaving}
                onClick={onBulkIncomplete}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                선택 미이행 처리
              </button>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={onBulkComplete}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-[#2563EB] px-3.5 py-1.5 text-sm font-bold text-white hover:bg-[#1D4ED8] shadow-xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCheck className="w-4 h-4" />
                {bulkSaving ? '일괄 처리 중...' : '선택 일괄 이행완료'}
              </button>
            </div>
          </div>

          {selectedTeachers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedTeachers.slice(0, 8).map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200/90 bg-white/90 px-2 py-0.5 text-xs font-bold text-slate-800"
                >
                  <span>{t.name}</span>
                  <button
                    type="button"
                    onClick={() => onToggleSelect(t.id)}
                    aria-label={`${t.name} 선택 해제`}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {selectedTeachers.length > 8 && (
                <span className="text-xs font-bold text-blue-800 num-tabular px-1">
                  외 +{selectedTeachers.length - 8}명
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Roster Body — Unified Scroll (No Inner Scrollbar) */}
      <div ref={scrollContainerRef} className="w-full min-w-0">
      {/* Loading Skeleton */}
      {loading ? (
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
              <div className="h-4.5 w-4.5 rounded bg-slate-200" />
              <div className="h-5 w-32 rounded bg-slate-200" />
              <div className="h-5 w-20 rounded bg-slate-200" />
              <div className="h-8 w-28 rounded-full bg-slate-100" />
              <div className="h-5 flex-1 rounded bg-slate-100" />
              <div className="h-5 w-32 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : filteredTeachers.length === 0 ? (
        /* Empty State — distinguish 0 raw monthlyTeachers vs. month filter vs. status/search filter */
        <div className="px-6 py-14 text-center space-y-3">
          {teachers.length > 0 ? (
            <>
              <p className="text-base font-bold text-slate-900">
                현재 상태·검색 필터 조건에 해당하는 교원이 없습니다.
              </p>
              <p className="text-sm text-slate-600 leading-relaxed">
                <span className="num-tabular font-bold text-slate-900">
                  {selectedMonth}
                </span>{' '}
                교원 총{' '}
                <span className="num-tabular font-bold text-slate-900">
                  {teachers.length}명
                </span>{' '}
                중{' '}
                {statusFilter !== '전체' && (
                  <span>상태 필터(&lsquo;{statusFilter}&rsquo;)</span>
                )}
                {statusFilter !== '전체' && searchQuery.trim() && ' · '}
                {searchQuery.trim() && (
                  <span>검색어(&lsquo;{searchQuery.trim()}&rsquo;)</span>
                )}{' '}
                조건으로 0명이 표시되고 있습니다.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onChangeFilter('전체');
                    onChangeSearch('');
                  }}
                  className="inline-flex items-center gap-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  상태·검색 필터 초기화 ({teachers.length}명 전체 보기)
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-base font-bold text-slate-900">
                <span className="num-tabular">{selectedMonth}</span> 교사망 점검 기록이 아직 없습니다.
              </p>
              <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
                새 월 점검을 시작하려면 상단 <strong className="text-slate-800">[기준 명단 관리]</strong>에서{' '}
                <span className="num-tabular font-bold text-slate-800">{selectedMonth}</span> 점검 명단을 생성해 주세요.
              </p>
              {fetchMeta && fetchMeta.availableMonths.length > 0 && (
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-sm">
                  <span className="font-semibold text-slate-600">기록이 있는 월 바로가기:</span>
                  {fetchMeta.availableMonths.slice(0, 6).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChangeMonth?.(m)}
                      className="min-h-[36px] rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-1 num-tabular text-xs sm:text-sm font-bold text-[#2563EB] hover:bg-blue-100 transition-colors cursor-pointer"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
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
                    className="inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                  >
                    기준 명단 관리 열기
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Data Table — Inner Scroll + Sticky Column Header */}
          <div className="hidden md:block w-full min-w-0">
            <table className="w-full table-fixed border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-[#F1F5F9] shadow-[inset_0_-2px_0_0_#e2e8f0] text-[13px] font-bold text-[#1E293B]">
                <tr>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-11 px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = someVisibleSelected;
                      }}
                      onChange={() => onToggleSelectAll(visibleIds)}
                      aria-label="표시된 교원 전체 선택"
                      className="h-4.5 w-4.5 rounded border-slate-400 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                    />
                  </th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[17%] px-2.5 lg:px-3 py-3">
                    IP 주소 / 정보
                  </th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[10%] px-2 lg:px-3 py-3">
                    이름
                  </th>
                  <th
                    aria-sort={sortIncompleteFirst ? 'ascending' : 'none'}
                    className={`sticky top-0 z-10 w-[13%] px-2 lg:px-3 py-3 transition-colors ${
                      sortIncompleteFirst
                        ? 'bg-rose-50/95 text-rose-800 shadow-[inset_0_-2px_0_0_#e11d48]'
                        : 'bg-[#F1F5F9]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={handleToggleSortIncompleteFirst}
                      className="inline-flex items-center gap-1.5 text-left font-bold cursor-pointer hover:text-rose-700 transition-colors"
                      title="클릭하여 미이행 우선 정렬 전환"
                    >
                      <span>점검 상태</span>
                      {sortIncompleteFirst ? (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-extrabold text-rose-700 leading-none whitespace-nowrap">
                          <ArrowUp className="w-3 h-3 shrink-0" />
                          미이행 우선
                        </span>
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </button>
                  </th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[10%] px-2 lg:px-3 py-3">
                    독촉 이력
                  </th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-auto px-2 lg:px-3 py-3">
                    사유 / 메모
                  </th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[176px] px-2 lg:px-3 py-3">
                    조치 · 안내
                  </th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[11%] px-2.5 lg:px-3.5 py-3 text-right">
                    최근 변경
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/75 text-[15px]">
                {filteredTeachers.map((teacher, idx) => {
                  const isSelected = selectedSet.has(teacher.id);
                  const isSaving = Boolean(savingIds[teacher.id]);
                  const remindCount = Number(teacher.remindCount) || 0;
                  const isPrioritizedIncomplete =
                    sortIncompleteFirst && teacher.status === '미이행';
                  const isAfterIncompleteGroup =
                    sortIncompleteFirst &&
                    idx > 0 &&
                    filteredTeachers[idx - 1].status === '미이행' &&
                    teacher.status !== '미이행';
                  return (
                    <tr
                      key={teacher.id}
                      className={`min-h-[56px] transition-colors ${
                        isAfterIncompleteGroup ? 'border-t-2 border-t-rose-200/90' : ''
                      } ${
                        isSelected
                          ? 'bg-blue-100/60 hover:bg-blue-100/80'
                          : isPrioritizedIncomplete
                            ? 'bg-rose-50/45 hover:bg-rose-50/85'
                            : teacher.status === '확인요청'
                              ? 'bg-amber-50/60 hover:bg-amber-100/60'
                              : 'odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/65'
                      }`}
                    >
                      <td
                        className={`px-3 py-3.5 text-center ${
                          isPrioritizedIncomplete && !isSelected
                            ? 'shadow-[inset_3px_0_0_0_#f43f5e]'
                            : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(teacher.id)}
                          aria-label={`${teacher.name} 선택`}
                          className="h-4.5 w-4.5 rounded border-slate-400 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                        />
                      </td>

                      <td className="px-2.5 lg:px-3.5 py-3.5 min-w-0">
                        {teacher.ipAddress ? (
                          <>
                            <div className="text-[14px] lg:text-[15px] num-tabular font-bold text-slate-900 truncate">
                              {teacher.ipAddress}
                            </div>
                            {(teacher.department || (teacher.pcInfo && teacher.pcInfo !== teacher.ipAddress)) && (
                              <div className="mt-0.5 text-xs font-medium text-slate-600 truncate">
                                {teacher.department || teacher.pcInfo}
                                {teacher.department && teacher.position ? ` · ${teacher.position}` : ''}
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="text-sm font-semibold text-slate-800 truncate">
                              {teacher.department || teacher.pcInfo || '—'}
                              {teacher.position ? ` · ${teacher.position}` : ''}
                            </div>
                            {teacher.department && teacher.pcInfo && (
                              <div className="mt-0.5 text-xs num-tabular font-semibold text-slate-600 truncate">
                                {teacher.pcInfo}
                              </div>
                            )}
                          </>
                        )}
                      </td>

                      <td className="px-2.5 lg:px-3.5 py-3.5 text-[14px] lg:text-[15px] font-bold text-slate-900 truncate">
                        {teacher.name}
                      </td>

                      <td className="px-2.5 lg:px-3.5 py-3.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <select
                            value={teacher.status}
                            disabled={isSaving}
                            onChange={(e) => {
                              const next = e.target.value as TeacherCheckStatus;
                              if (next === '제외') {
                                onOpenMemoModal(teacher, '제외');
                              } else {
                                onQuickStatusChange(teacher, next);
                              }
                            }}
                            aria-label={`${teacher.name} 점검 상태 변경`}
                            className={`max-w-full min-h-[36px] rounded-full border-2 px-3 py-1 text-[13px] font-extrabold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 transition-colors cursor-pointer disabled:opacity-60 ${getStatusSelectClasses(
                              teacher.status
                            )}`}
                          >
                            <option value="미이행">미이행</option>
                            {teacher.status === '확인요청' && (
                              <option value="확인요청">확인요청</option>
                            )}
                            <option value="이행완료">이행완료</option>
                            <option value="제외">제외</option>
                          </select>
                        </div>
                      </td>

                      <td className="px-2.5 lg:px-3.5 py-3.5 min-w-0">
                        {remindCount === 0 ? (
                          teacher.status === '미이행' ? (
                            <span className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-bold text-[#334155] whitespace-nowrap">
                              미발송
                            </span>
                          ) : (
                            <span className="text-sm font-semibold text-slate-400">—</span>
                          )
                        ) : (
                          <div className="space-y-1 min-w-0">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold num-tabular whitespace-nowrap ${
                                remindCount >= 2
                                  ? 'border-rose-300 bg-rose-50 text-rose-700'
                                  : 'border-amber-300 bg-amber-50 text-amber-800'
                              }`}
                            >
                              {formatRemindCountBadge(remindCount)}
                            </span>
                            {teacher.lastRemindedAt && (
                              <div className="text-xs num-tabular font-semibold text-slate-600 pl-0.5 truncate">
                                {teacher.lastRemindedAt.slice(5)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-2 lg:px-3 py-3.5 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenMemoModal(teacher)}
                            className="group flex-1 min-w-0 text-left flex items-center gap-2 rounded-lg px-2 py-1.5 -mx-1.5 hover:bg-slate-200/60 transition-colors cursor-pointer"
                            title="사유 또는 메모 입력/수정"
                          >
                            <MessageSquareText className="w-4 h-4 text-slate-400 group-hover:text-slate-700 shrink-0" />
                            {teacher.memo ? (
                              <span className="text-sm font-medium text-slate-800 truncate">
                                {teacher.memo}
                              </span>
                            ) : (
                              <span className="text-sm text-slate-500 truncate">
                                {teacher.status === '제외' ? '제외 사유 입력...' : '메모 추가...'}
                              </span>
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="px-2 lg:px-3 py-3.5 whitespace-nowrap">
                        {isIncompleteOrUnder100Teacher(teacher) ? (
                          <div className="flex items-center gap-1.5">
                            <a
                              href={buildSsamPcUrl(teacher)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2 py-1 text-[11px] font-extrabold text-indigo-700 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors whitespace-nowrap"
                              title={`${teacher.name} 선생님 쌤PC 원격·방문 조치 접수 열기`}
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              쌤PC 접수
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopyIndividualNotice(teacher)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                                copiedNoticeTeacherId === teacher.id
                                  ? 'border-emerald-300 bg-emerald-600 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-[#2563EB]'
                              }`}
                              title={`${teacher.name} 선생님 개별 쿨메신저 안내문 복사`}
                            >
                              {copiedNoticeTeacherId === teacher.id ? (
                                <>
                                  <Check className="w-3 h-3 shrink-0" />
                                  복사됨
                                </>
                              ) : (
                                <>
                                  <ClipboardCopy className="w-3 h-3 shrink-0" />
                                  안내문 복사
                                </>
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-2.5 lg:px-3.5 py-3.5 text-right min-w-0">
                        <div className="num-tabular text-[12px] lg:text-[13px] font-semibold text-slate-700 truncate">
                          {teacher.updatedAt || '—'}
                        </div>
                        {teacher.updatedBy && (
                          <div className="mt-0.5 text-xs font-medium text-slate-500 truncate">
                            {teacher.updatedBy}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive List */}
          <div className="md:hidden w-full min-w-0 divide-y divide-slate-200/80">
            <div
              className={`sticky top-0 z-10 flex items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-b text-sm font-bold transition-colors ${
                sortIncompleteFirst
                  ? 'bg-rose-50/95 border-rose-200 text-[#1E293B]'
                  : 'bg-[#F1F5F9] border-slate-200 text-[#1E293B]'
              }`}
            >
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={() => onToggleSelectAll(visibleIds)}
                  className="h-4.5 w-4.5 rounded border-slate-400 text-[#2563EB]"
                />
                <span className="num-tabular">표시된 {filteredTeachers.length}명 전체 선택</span>
              </label>
              {sortIncompleteFirst && (
                <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[11px] font-extrabold text-rose-700 whitespace-nowrap">
                  <ArrowUp className="w-3 h-3 shrink-0" />
                  미이행 우선
                </span>
              )}
            </div>

            {filteredTeachers.map((teacher, idx) => {
              const isSelected = selectedSet.has(teacher.id);
              const isSaving = Boolean(savingIds[teacher.id]);
              const remindCount = Number(teacher.remindCount) || 0;
              const isPrioritizedIncomplete =
                sortIncompleteFirst && teacher.status === '미이행';
              const isAfterIncompleteGroup =
                sortIncompleteFirst &&
                idx > 0 &&
                filteredTeachers[idx - 1].status === '미이행' &&
                teacher.status !== '미이행';
              return (
                <div
                  key={teacher.id}
                  className={`p-5 space-y-3 transition-colors ${
                    isAfterIncompleteGroup ? 'border-t-2 border-t-rose-200/90' : ''
                  } ${
                    isSelected
                      ? 'bg-blue-50/80'
                      : isPrioritizedIncomplete
                        ? 'bg-rose-50/45 shadow-[inset_3px_0_0_0_#f43f5e]'
                        : teacher.status === '확인요청'
                          ? 'bg-amber-50/50'
                          : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex items-start gap-3 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(teacher.id)}
                        className="mt-1 h-4.5 w-4.5 rounded border-slate-400 text-[#2563EB] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-base font-bold text-slate-900">
                          {teacher.name}
                        </div>
                        <div className="mt-0.5 text-sm font-bold text-slate-700 num-tabular">
                          {teacher.ipAddress || teacher.department || teacher.pcInfo || '—'}
                          {teacher.ipAddress && teacher.department ? ` · ${teacher.department}` : ''}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          {remindCount > 0 ? (
                            <>
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold num-tabular ${
                                  remindCount >= 2
                                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                                    : 'border-amber-300 bg-amber-50 text-amber-800'
                                }`}
                              >
                                {formatRemindCountBadge(remindCount)}
                              </span>
                              {teacher.lastRemindedAt && (
                                <span className="text-xs font-semibold text-slate-600 num-tabular">
                                  {teacher.lastRemindedAt.slice(5)}
                                </span>
                              )}
                            </>
                          ) : teacher.status === '미이행' ? (
                            <span className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-[#334155]">
                              미발송
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </label>

                    <select
                      value={teacher.status}
                      disabled={isSaving}
                      onChange={(e) => {
                        const next = e.target.value as TeacherCheckStatus;
                        if (next === '제외') {
                          onOpenMemoModal(teacher, '제외');
                        } else {
                          onQuickStatusChange(teacher, next);
                        }
                      }}
                      className={`min-h-[40px] rounded-full border-2 px-3.5 py-1 text-sm font-extrabold shrink-0 ${getStatusSelectClasses(
                        teacher.status
                      )}`}
                    >
                      <option value="미이행">미이행</option>
                      {teacher.status === '확인요청' && (
                        <option value="확인요청">확인요청</option>
                      )}
                      <option value="이행완료">이행완료</option>
                      <option value="제외">제외</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pl-7">
                    <button
                      type="button"
                      onClick={() => onOpenMemoModal(teacher)}
                      className="text-left text-sm font-medium text-slate-700 hover:text-slate-900 underline-offset-2 hover:underline cursor-pointer"
                    >
                      {teacher.memo ? teacher.memo : '메모 / 제외 사유 입력'}
                    </button>
                  </div>

                  {isIncompleteOrUnder100Teacher(teacher) && (
                    <div className="flex flex-wrap items-center gap-2 pl-7 pt-1">
                      <a
                        href={buildSsamPcUrl(teacher)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 min-h-[36px] rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-extrabold text-indigo-700 hover:bg-indigo-600 hover:text-white transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        쌤PC 접수
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyIndividualNotice(teacher)}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                          copiedNoticeTeacherId === teacher.id
                            ? 'border-emerald-300 bg-emerald-600 text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-[#2563EB]'
                        }`}
                      >
                        {copiedNoticeTeacherId === teacher.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            복사됨
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="w-3.5 h-3.5 shrink-0" />
                            안내문 복사
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      </div>

      {/* Footer Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-t border-slate-200 bg-slate-50/80 rounded-b-2xl text-xs sm:text-sm text-slate-600">
        <span className="num-tabular font-bold text-slate-800">
          표시 {filteredTeachers.length}명 / {selectedMonth} {teachers.length}명
          {fetchMeta && fetchMeta.rawTotalCount > teachers.length
            ? ` (전체 수신 ${fetchMeta.rawTotalCount}건)`
            : ''}
        </span>
        <span className="hidden sm:inline text-xs font-medium text-slate-600">
          상태를 &lsquo;제외&rsquo;로 변경하면 사유(연가·병가·출장·휴직·공용·퇴직 등)를 바로 기록할 수 있습니다.
        </span>
      </div>
    </section>
  );
};
