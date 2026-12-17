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

const SORT_INCOMPLETE_STORAGE_KEY = 'boan_teacher_sort_incomplete_first';

const STATUS_SORT_PRIORITY: Record<TeacherCheckStatus, number> = {
  점수미달: 0,
  미이행: 1,
  확인요청: 2,
  이행완료: 3,
  제외: 4,
};

function getStatusSelectClasses(status: TeacherCheckStatus): string {
  switch (status) {
    case '이행완료':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80';
    case '점수미달':
      return 'border-violet-300 bg-violet-50 text-violet-700 hover:bg-violet-100/80';
    case '확인요청':
      return 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100/80';
    case '미이행':
      return 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100/80';
    case '제외':
      return 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/70';
  }
}

function isIncompleteOrUnder100Teacher(teacher: TeacherRecord): boolean {
  if (teacher.status === '미이행' || teacher.status === '점수미달') return true;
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
        status: teacher.status,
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
    <section className="w-full min-w-0 rounded-xl border border-slate-200/95 bg-white shadow-2xs overflow-hidden">
      {/* Slim Top Toolbar: Incomplete-First Sort Toggle + Search ONLY */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3.5 sm:px-4 py-2 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            role="switch"
            aria-checked={sortIncompleteFirst}
            onClick={handleToggleSortIncompleteFirst}
            className={`inline-flex items-center gap-2 h-8 sm:h-9 rounded-lg border px-2.5 sm:px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sortIncompleteFirst
                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100/80'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
            title="미이행 교원이 테이블 최상단에 오도록 자동 정렬"
          >
            <ArrowUpDown
              className={`w-3.5 h-3.5 shrink-0 ${
                sortIncompleteFirst ? 'text-rose-600' : 'text-slate-500'
              }`}
            />
            <span>미이행 우선 정렬</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                sortIncompleteFirst ? 'bg-rose-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                  sortIncompleteFirst ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          {statusFilter !== '전체' && (
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 truncate">
              <span className="font-bold text-slate-800">{statusFilter}</span>
              <span>필터 적용 중</span>
              <button
                type="button"
                onClick={() => onChangeFilter('전체')}
                className="font-bold text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
              >
                전체 보기
              </button>
            </div>
          )}
        </div>

        {/* Search + Refresh */}
        <div className="flex items-center gap-1.5 flex-1 sm:flex-initial sm:justify-end min-w-0">
          <div className="relative flex-1 sm:w-64 lg:w-80 min-w-[160px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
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
              placeholder="이름(초성)·부서·IP 검색"
              aria-label="교원 검색 (초성 검색 지원)"
              className="w-full h-8 sm:h-9 rounded-lg border border-slate-300 bg-slate-50/70 pl-8 pr-8 text-xs sm:text-[13px] text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={handleClearSearchKeepSelection}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-200/80 text-slate-600 hover:bg-slate-300 hover:text-slate-900 transition-colors cursor-pointer"
                title="검색어 초기화 (선택 유지)"
                aria-label="검색어 초기화"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            title="데이터 새로고침"
            aria-label="데이터 새로고침"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Contextual Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-col gap-1.5 px-3.5 sm:px-4 py-2 bg-blue-50 border-b border-blue-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-[13px] text-blue-950">
              <span className="font-extrabold num-tabular text-[#2563EB]">
                {selectedIds.length}명 누적 선택됨
              </span>
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={handleClearSearchKeepSelection}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2 py-0.5 text-xs font-bold text-[#2563EB] hover:bg-blue-100/60 transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  검색어 지우고 추가 검색
                </button>
              )}
              <button
                type="button"
                onClick={onClearSelection}
                className="text-xs font-bold text-blue-800 hover:text-blue-950 underline underline-offset-4 cursor-pointer"
              >
                선택 해제
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={bulkSaving}
                onClick={onBulkIncomplete}
                className="inline-flex items-center gap-1 h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                선택 미이행
              </button>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={onBulkComplete}
                className="inline-flex items-center gap-1.5 h-8 rounded-lg bg-[#2563EB] px-3 text-xs font-bold text-white hover:bg-[#1D4ED8] shadow-2xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {bulkSaving ? '일괄 처리 중...' : '선택 일괄 이행완료'}
              </button>
            </div>
          </div>

          {selectedTeachers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {selectedTeachers.slice(0, 10).map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white/90 px-1.5 py-0.5 text-[11px] font-bold text-slate-800"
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
              {selectedTeachers.length > 10 && (
                <span className="text-[11px] font-bold text-blue-800 num-tabular px-1">
                  외 +{selectedTeachers.length - 10}명
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Roster Body */}
      <div ref={scrollContainerRef} className="w-full min-w-0">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-2.5 animate-pulse">
                <div className="h-4 w-4 rounded bg-slate-200" />
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="h-4 w-16 rounded bg-slate-200" />
                <div className="h-7 w-28 rounded-lg bg-slate-100" />
                <div className="h-4 flex-1 rounded bg-slate-100" />
                <div className="h-4 w-24 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : filteredTeachers.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2.5">
            {teachers.length > 0 ? (
              <>
                <p className="text-sm font-bold text-slate-900">
                  현재 상태·검색 조건에 해당하는 교원이 없습니다.
                </p>
                <p className="text-xs text-slate-500">
                  {selectedMonth} 교원 총 {teachers.length}명 중{' '}
                  {statusFilter !== '전체' && `상태(${statusFilter})`}
                  {statusFilter !== '전체' && searchQuery.trim() && ' · '}
                  {searchQuery.trim() && `검색어(${searchQuery.trim()})`} 조건으로 0명이 표시됩니다.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeFilter('전체');
                      onChangeSearch('');
                    }}
                    className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    필터 초기화 ({teachers.length}명 전체 보기)
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm font-bold text-slate-900">
                  <span className="num-tabular">{selectedMonth}</span> 교사망 점검 기록이 아직 없습니다.
                </p>
                <p className="text-xs text-slate-500 max-w-lg mx-auto">
                  새 월 점검을 시작하려면 상단 <strong className="text-slate-700">[기준 명단]</strong>에서{' '}
                  <span className="num-tabular font-bold text-slate-700">{selectedMonth}</span> 점검 명단을 생성해 주세요.
                </p>
                {fetchMeta && fetchMeta.availableMonths.length > 0 && (
                  <div className="pt-1 flex flex-wrap items-center justify-center gap-1.5 text-xs">
                    <span className="font-semibold text-slate-500">기록 있는 월:</span>
                    {fetchMeta.availableMonths.slice(0, 6).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onChangeMonth?.(m)}
                        className="h-7 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 num-tabular text-xs font-bold text-[#2563EB] hover:bg-blue-100 cursor-pointer"
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
                <div className="pt-1.5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    다시 불러오기
                  </button>
                  {onOpenRoster && (
                    <button
                      type="button"
                      onClick={onOpenRoster}
                      className="inline-flex items-center gap-1.5 h-8 rounded-lg bg-[#2563EB] px-3 text-xs font-bold text-white hover:bg-[#1D4ED8] cursor-pointer"
                    >
                      기준 명단 열기
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Desktop High-Density Table (10+ rows visible at a glance) */}
            <div className="hidden md:block w-full min-w-0 overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-[#F1F5F9] border-b border-slate-200 text-[12px] font-bold text-slate-700">
                  <tr>
                    <th className="w-10 px-2.5 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = someVisibleSelected;
                        }}
                        onChange={() => onToggleSelectAll(visibleIds)}
                        aria-label="표시된 교원 전체 선택"
                        className="h-4 w-4 rounded border-slate-400 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                      />
                    </th>
                    <th className="w-[15%] px-2 py-2 whitespace-nowrap">IP · 부서</th>
                    <th className="w-[9%] px-2 py-2 whitespace-nowrap">이름</th>
                    <th
                      aria-sort={sortIncompleteFirst ? 'ascending' : 'none'}
                      className={`w-[162px] px-2 py-2 whitespace-nowrap transition-colors ${
                        sortIncompleteFirst
                          ? 'bg-rose-50/95 text-rose-800 shadow-[inset_0_-2px_0_0_#e11d48]'
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={handleToggleSortIncompleteFirst}
                        className="inline-flex items-center gap-1 text-left font-bold cursor-pointer hover:text-rose-700 transition-colors"
                        title="클릭하여 미이행 우선 정렬 전환"
                      >
                        <span>점검 상태</span>
                        {sortIncompleteFirst ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1 py-0.5 text-[10px] font-extrabold text-rose-700 leading-none">
                            <ArrowUp className="w-2.5 h-2.5 shrink-0" />
                            우선
                          </span>
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                      </button>
                    </th>
                    <th className="w-[74px] px-2 py-2 whitespace-nowrap">독촉</th>
                    <th className="w-auto px-2 py-2 whitespace-nowrap">사유 / 메모</th>
                    <th className="w-[154px] px-2 py-2 whitespace-nowrap">조치 · 안내</th>
                    <th className="w-[10%] px-2.5 py-2 text-right whitespace-nowrap">최근 변경</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {filteredTeachers.map((teacher, idx) => {
                    const isSelected = selectedSet.has(teacher.id);
                    const isSaving = Boolean(savingIds[teacher.id]);
                    const remindCount = Number(teacher.remindCount) || 0;
                    const isDimmedRow =
                      teacher.status === '이행완료' || teacher.status === '제외';
                    const isFollowUpStatus =
                      teacher.status === '미이행' || teacher.status === '점수미달';
                    const prevWasFollowUp =
                      idx > 0 &&
                      (filteredTeachers[idx - 1].status === '미이행' ||
                        filteredTeachers[idx - 1].status === '점수미달');
                    const isPrioritizedIncomplete =
                      sortIncompleteFirst && isFollowUpStatus;
                    const isAfterIncompleteGroup =
                      sortIncompleteFirst && prevWasFollowUp && !isFollowUpStatus;

                    return (
                      <tr
                        key={teacher.id}
                        className={`transition-all ${
                          isAfterIncompleteGroup ? 'border-t-2 border-t-rose-200/90' : ''
                        } ${
                          isSelected
                            ? 'bg-blue-50/90 hover:bg-blue-100/70'
                            : isDimmedRow
                              ? 'bg-slate-50/90 opacity-60 hover:opacity-100 focus-within:opacity-100'
                              : teacher.status === '점수미달'
                                ? 'bg-violet-50/50 hover:bg-violet-50/90'
                                : isPrioritizedIncomplete
                                  ? 'bg-rose-50/35 hover:bg-rose-50/75'
                                  : teacher.status === '확인요청'
                                    ? 'bg-amber-50/50 hover:bg-amber-50/90'
                                    : 'bg-white hover:bg-blue-50/45'
                        }`}
                      >
                        {/* 1. Checkbox */}
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => onToggleSelect(teacher.id)}
                            aria-label={`${teacher.name} 선택`}
                            className="h-4 w-4 rounded border-slate-400 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                          />
                        </td>

                        {/* 2. IP / Department */}
                        <td className="px-2 py-1.5 min-w-0">
                          {teacher.ipAddress ? (
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <span
                                className={`num-tabular text-xs font-bold truncate ${
                                  isDimmedRow ? 'text-slate-600' : 'text-slate-800'
                                }`}
                              >
                                {teacher.ipAddress}
                              </span>
                              {teacher.department && (
                                <span className="text-[11px] font-medium text-slate-400 truncate">
                                  {teacher.department}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="text-xs font-semibold text-slate-700 truncate">
                              {teacher.department || teacher.pcInfo || '—'}
                            </div>
                          )}
                        </td>

                        {/* 3. Name */}
                        <td
                          className={`px-2 py-1.5 font-bold truncate ${
                            isDimmedRow ? 'text-slate-600' : 'text-slate-900'
                          }`}
                          title={
                            teacher.department
                              ? `${teacher.name} (${teacher.department})`
                              : teacher.name
                          }
                        >
                          {teacher.name}
                        </td>

                        {/* 4. Status Dropdown + One-Click [✓ 완료] Button */}
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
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
                              className={`h-7 rounded-md border px-2 text-xs font-extrabold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 transition-colors cursor-pointer disabled:opacity-60 ${getStatusSelectClasses(
                                teacher.status
                              )}`}
                            >
                              <option value="미이행">미이행</option>
                              <option value="점수미달">점수미달</option>
                              {teacher.status === '확인요청' && (
                                <option value="확인요청">확인요청</option>
                              )}
                              <option value="이행완료">이행완료</option>
                              <option value="제외">제외</option>
                            </select>

                            {(teacher.status === '미이행' ||
                              teacher.status === '점수미달' ||
                              teacher.status === '확인요청') && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => onQuickStatusChange(teacher, '이행완료')}
                                title={`${teacher.name} 선생님 원클릭 이행완료 처리`}
                                className="inline-flex items-center justify-center gap-0.5 h-7 rounded-md bg-[#059669] px-2 text-[11px] font-bold text-white hover:bg-[#047857] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3 h-3 shrink-0" />
                                완료
                              </button>
                            )}
                          </div>
                        </td>

                        {/* 5. Reminder History */}
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {remindCount === 0 ? (
                            isFollowUpStatus ? (
                              <span className="text-[11px] font-semibold text-slate-400">
                                미발송
                              </span>
                            ) : (
                              <span className="text-xs text-slate-300">—</span>
                            )
                          ) : (
                            <span
                              title={
                                teacher.lastRemindedAt
                                  ? `최근 발송: ${teacher.lastRemindedAt}`
                                  : undefined
                              }
                              className={`num-tabular text-xs font-extrabold ${
                                remindCount >= 2 ? 'text-rose-600' : 'text-amber-700'
                              }`}
                            >
                              {formatRemindCountBadge(remindCount)}
                            </span>
                          )}
                        </td>

                        {/* 6. Memo */}
                        <td className="px-2 py-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenMemoModal(teacher)}
                            className="group w-full min-w-0 text-left flex items-center gap-1.5 rounded-md px-1.5 py-1 -mx-1.5 hover:bg-slate-200/60 transition-colors cursor-pointer"
                            title={teacher.memo || '사유 또는 메모 입력/수정'}
                          >
                            <MessageSquareText className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 shrink-0" />
                            {teacher.memo ? (
                              <span className="text-xs font-medium text-slate-700 truncate">
                                {teacher.memo}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400 truncate">
                                {teacher.status === '제외' ? '제외 사유...' : '메모 추가...'}
                              </span>
                            )}
                          </button>
                        </td>

                        {/* 7. Remote Help & Individual Notice */}
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {isIncompleteOrUnder100Teacher(teacher) ? (
                            <div className="inline-flex items-center gap-1">
                              <a
                                href={buildSsamPcUrl(teacher)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 h-7 rounded-md border border-indigo-200 bg-indigo-50/80 px-2 text-[11px] font-bold text-indigo-700 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors whitespace-nowrap"
                                title={`${teacher.name} 선생님 쌤PC 원격·방문 조치 접수`}
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                쌤PC
                              </a>
                              <button
                                type="button"
                                onClick={() => handleCopyIndividualNotice(teacher)}
                                className={`inline-flex items-center gap-1 h-7 rounded-md border px-2 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                                  copiedNoticeTeacherId === teacher.id
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-[#2563EB]'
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
                                    안내문
                                  </>
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </td>

                        {/* 8. Updated At */}
                        <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                          <span className="num-tabular text-[11px] font-medium text-slate-500">
                            {teacher.updatedAt ? teacher.updatedAt.slice(5) : '—'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Compact Mobile List (< md) */}
            <div className="md:hidden w-full min-w-0 divide-y divide-slate-200/80">
              <div
                className={`sticky top-0 z-10 flex items-center justify-between gap-2 px-3.5 py-2 border-b text-xs font-bold ${
                  sortIncompleteFirst
                    ? 'bg-rose-50/95 border-rose-200 text-slate-800'
                    : 'bg-[#F1F5F9] border-slate-200 text-slate-800'
                }`}
              >
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={() => onToggleSelectAll(visibleIds)}
                    className="h-4 w-4 rounded border-slate-400 text-[#2563EB]"
                  />
                  <span className="num-tabular">표시 {filteredTeachers.length}명 전체 선택</span>
                </label>
                {sortIncompleteFirst && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-rose-700">
                    <ArrowUp className="w-3 h-3 shrink-0" />
                    미이행 우선
                  </span>
                )}
              </div>

              {filteredTeachers.map((teacher, idx) => {
                const isSelected = selectedSet.has(teacher.id);
                const isSaving = Boolean(savingIds[teacher.id]);
                const remindCount = Number(teacher.remindCount) || 0;
                const isDimmedRow =
                  teacher.status === '이행완료' || teacher.status === '제외';
                const isFollowUpStatus =
                  teacher.status === '미이행' || teacher.status === '점수미달';
                const prevWasFollowUp =
                  idx > 0 &&
                  (filteredTeachers[idx - 1].status === '미이행' ||
                    filteredTeachers[idx - 1].status === '점수미달');
                const isAfterIncompleteGroup =
                  sortIncompleteFirst && prevWasFollowUp && !isFollowUpStatus;

                return (
                  <div
                    key={teacher.id}
                    className={`p-3.5 space-y-2 transition-opacity ${
                      isAfterIncompleteGroup ? 'border-t-2 border-t-rose-200/90' : ''
                    } ${
                      isSelected
                        ? 'bg-blue-50/80'
                        : isDimmedRow
                          ? 'bg-slate-50/90 opacity-65'
                          : teacher.status === '점수미달'
                            ? 'bg-violet-50/45'
                            : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(teacher.id)}
                          className="h-4 w-4 rounded border-slate-400 text-[#2563EB] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-extrabold text-slate-900">
                              {teacher.name}
                            </span>
                            <span className="text-xs font-medium text-slate-500 num-tabular truncate">
                              {teacher.ipAddress || teacher.department || '—'}
                            </span>
                          </div>
                          {remindCount > 0 && (
                            <span className="text-[11px] font-bold text-amber-700 num-tabular">
                              {formatRemindCountBadge(remindCount)}
                            </span>
                          )}
                        </div>
                      </label>

                      <div className="flex items-center gap-1.5 shrink-0">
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
                          className={`h-8 rounded-md border px-2 text-xs font-extrabold ${getStatusSelectClasses(
                            teacher.status
                          )}`}
                        >
                          <option value="미이행">미이행</option>
                          <option value="점수미달">점수미달</option>
                          {teacher.status === '확인요청' && (
                            <option value="확인요청">확인요청</option>
                          )}
                          <option value="이행완료">이행완료</option>
                          <option value="제외">제외</option>
                        </select>

                        {(teacher.status === '미이행' ||
                          teacher.status === '점수미달' ||
                          teacher.status === '확인요청') && (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => onQuickStatusChange(teacher, '이행완료')}
                            className="inline-flex items-center gap-0.5 h-8 rounded-md bg-[#059669] px-2.5 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            완료
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pl-6.5">
                      <button
                        type="button"
                        onClick={() => onOpenMemoModal(teacher)}
                        className="text-left text-xs font-medium text-slate-600 hover:text-slate-900 truncate max-w-full cursor-pointer"
                      >
                        {teacher.memo ? teacher.memo : '메모 / 제외 사유 입력'}
                      </button>

                      {isIncompleteOrUnder100Teacher(teacher) && (
                        <div className="flex items-center gap-1.5">
                          <a
                            href={buildSsamPcUrl(teacher)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 h-7 rounded-md border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-bold text-indigo-700"
                          >
                            <ExternalLink className="w-3 h-3" />
                            쌤PC
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyIndividualNotice(teacher)}
                            className={`inline-flex items-center gap-1 h-7 rounded-md border px-2 text-[11px] font-bold cursor-pointer ${
                              copiedNoticeTeacherId === teacher.id
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            {copiedNoticeTeacherId === teacher.id ? (
                              <>
                                <Check className="w-3 h-3" />
                                복사됨
                              </>
                            ) : (
                              <>
                                <ClipboardCopy className="w-3 h-3" />
                                안내문
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Compact Table Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-slate-200 bg-slate-50/80 text-xs text-slate-600">
        <span className="num-tabular font-bold text-slate-700">
          표시 {filteredTeachers.length}명 / 전체 {teachers.length}명
        </span>
        <span className="hidden sm:inline text-[11px] font-medium text-slate-500">
          완료·제외 행은 자동으로 톤다운되어 미이행 교원만 선명하게 구분됩니다.
        </span>
      </div>
    </section>
  );
};
