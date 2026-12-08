import React, { useMemo } from 'react';
import {
  CheckCheck,
  MessageSquareText,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type {
  TeacherCheckStatus,
  TeacherFetchMeta,
  TeacherRecord,
} from '../types/boan';
import { formatRemindCountBadge } from '../utils/messengerHelper.js';

interface TeacherTableProps {
  teachers: TeacherRecord[];
  selectedMonth: string;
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
  savingIds: Record<string, boolean>;
  bulkSaving: boolean;
}

const BASE_FILTER_TABS: Array<'전체' | TeacherCheckStatus> = [
  '전체',
  '미이행',
  '이행완료',
  '제외',
];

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

export const TeacherTable: React.FC<TeacherTableProps> = ({
  teachers,
  selectedMonth,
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
  savingIds,
  bulkSaving,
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

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers.filter((t) => {
      if (statusFilter !== '전체' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.ipAddress || '').toLowerCase().includes(q) ||
        (t.department || '').toLowerCase().includes(q) ||
        (t.pcInfo || '').toLowerCase().includes(q) ||
        (t.position || '').toLowerCase().includes(q) ||
        (t.memo || '').toLowerCase().includes(q)
      );
    });
  }, [teachers, statusFilter, searchQuery]);

  const visibleIds = useMemo(() => filteredTeachers.map((t) => t.id), [filteredTeachers]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));
  const someVisibleSelected =
    visibleIds.some((id) => selectedSet.has(id)) && !allVisibleSelected;

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 px-5 py-4 border-b border-slate-200">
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

        {/* Search & Refresh */}
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 lg:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="이름, IP 주소, 사유/메모 검색"
              aria-label="교원 검색"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onChangeSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                aria-label="검색어 지우기"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-50"
            title="데이터 새로고침"
            aria-label="데이터 새로고침"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Contextual Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-blue-50 border-b border-blue-200">
          <div className="flex items-center gap-3 text-sm text-blue-950">
            <span className="font-extrabold num-tabular text-[#2563EB]">
              {selectedIds.length}명 선택됨
            </span>
            <button
              type="button"
              onClick={onClearSelection}
              className="text-sm font-bold text-blue-800 hover:text-blue-950 underline underline-offset-4 cursor-pointer"
            >
              선택 해제
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={bulkSaving}
              onClick={onBulkIncomplete}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              선택 미이행 처리
            </button>
            <button
              type="button"
              disabled={bulkSaving}
              onClick={onBulkComplete}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1D4ED8] shadow-xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              {bulkSaving ? '일괄 처리 중...' : '선택 일괄 이행완료'}
            </button>
          </div>
        </div>
      )}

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
          ) : fetchMeta && fetchMeta.rawTotalCount > 0 ? (
            <>
              <p className="text-base font-bold text-slate-900">
                선택된 월(<span className="num-tabular">{selectedMonth}</span>)과 일치하는 교원 데이터가 0건입니다.
              </p>
              <p className="text-sm text-slate-600 leading-relaxed">
                <code className="num-tabular font-semibold">getAllData</code>에서 전체{' '}
                <code className="num-tabular font-semibold">
                  {fetchMeta.detectedKey || 'monthlyTeachers'}
                </code>{' '}
                <span className="num-tabular font-extrabold text-slate-900">
                  {fetchMeta.rawTotalCount}건
                </span>
                을 수신했으나, 선택된 월(
                <span className="num-tabular font-bold text-slate-900">{selectedMonth}</span>
                ) 조건에서 모두 걸러졌습니다.
              </p>
              {fetchMeta.availableMonths.length > 0 ? (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2 text-sm">
                  <span className="font-semibold text-slate-600">수신된 월 데이터:</span>
                  {fetchMeta.availableMonths.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChangeMonth?.(m)}
                      className="min-h-[38px] rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-1.5 num-tabular font-bold text-[#2563EB] hover:bg-blue-100 transition-colors cursor-pointer"
                    >
                      {m} 보기
                    </button>
                  ))}
                </div>
              ) : (
                fetchMeta.rawMonthSamples.length > 0 && (
                  <p className="text-xs font-semibold num-tabular text-amber-800">
                    수신된 month 값 예시: {fetchMeta.rawMonthSamples.join(', ')}
                  </p>
                )
              )}
            </>
          ) : (
            <>
              <p className="text-base font-bold text-slate-900">
                getAllData 응답의 monthlyTeachers 데이터가 0건입니다.
              </p>
              <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
                {fetchMeta && !fetchMeta.detectedKey ? (
                  <>
                    응답에 <code className="num-tabular font-semibold">monthlyTeachers</code> 배열이 포함되어 있지 않습니다.
                    {fetchMeta.responseKeys.length > 0 && (
                      <span className="block mt-1.5 num-tabular text-xs font-medium text-slate-500">
                        수신된 응답 키: {fetchMeta.responseKeys.join(', ')}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    Google Apps Script가 <span className="num-tabular font-bold text-slate-800">{selectedMonth}</span> 기준으로 반환한{' '}
                    <code className="num-tabular font-semibold">monthlyTeachers</code> 배열이 비어 있습니다(0건).{' '}
                    Google Sheets의 <code className="num-tabular font-semibold">Monthly_Teacher</code> 탭 월 값(예: {selectedMonth})을 확인하거나 기준 명단 관리에서 이번 달 점검 명단을 생성해 주세요.
                  </>
                )}
              </p>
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
          {/* Desktop Data Table */}
          <div className="hidden md:block overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-[#F1F5F9] border-b-2 border-slate-200 text-[13px] font-bold text-[#1E293B]">
                <tr>
                  <th className="w-12 px-4 py-3.5 text-center">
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
                  <th className="w-44 px-3.5 py-3.5">IP 주소 / 정보</th>
                  <th className="w-32 px-3.5 py-3.5">이름</th>
                  <th className="w-48 px-3.5 py-3.5">점검 상태</th>
                  <th className="w-36 px-3.5 py-3.5">독촉 이력</th>
                  <th className="px-3.5 py-3.5">사유 / 메모</th>
                  <th className="w-36 px-4 py-3.5 text-right">최근 변경</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/75 text-[15px]">
                {filteredTeachers.map((teacher) => {
                  const isSelected = selectedSet.has(teacher.id);
                  const isSaving = Boolean(savingIds[teacher.id]);
                  const remindCount = Number(teacher.remindCount) || 0;
                  return (
                    <tr
                      key={teacher.id}
                      className={`min-h-[56px] transition-colors ${
                        isSelected
                          ? 'bg-blue-100/60 hover:bg-blue-100/80'
                          : teacher.status === '확인요청'
                            ? 'bg-amber-50/60 hover:bg-amber-100/60'
                            : 'odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/65'
                      }`}
                    >
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(teacher.id)}
                          aria-label={`${teacher.name} 선택`}
                          className="h-4.5 w-4.5 rounded border-slate-400 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                        />
                      </td>

                      <td className="px-3.5 py-3.5">
                        {teacher.ipAddress ? (
                          <>
                            <div className="text-[15px] num-tabular font-bold text-slate-900 truncate max-w-[180px]">
                              {teacher.ipAddress}
                            </div>
                            {(teacher.department || (teacher.pcInfo && teacher.pcInfo !== teacher.ipAddress)) && (
                              <div className="mt-0.5 text-xs font-medium text-slate-600 truncate max-w-[180px]">
                                {teacher.department || teacher.pcInfo}
                                {teacher.department && teacher.position ? ` · ${teacher.position}` : ''}
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="text-sm font-semibold text-slate-800 truncate max-w-[180px]">
                              {teacher.department || teacher.pcInfo || '—'}
                              {teacher.position ? ` · ${teacher.position}` : ''}
                            </div>
                            {teacher.department && teacher.pcInfo && (
                              <div className="mt-0.5 text-xs num-tabular font-semibold text-slate-600 truncate max-w-[180px]">
                                {teacher.pcInfo}
                              </div>
                            )}
                          </>
                        )}
                      </td>

                      <td className="px-3.5 py-3.5 text-[15px] font-bold text-slate-900 whitespace-nowrap">
                        {teacher.name}
                      </td>

                      <td className="px-3.5 py-3.5">
                        <div className="flex items-center gap-2">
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
                            className={`min-h-[36px] rounded-full border-2 px-3.5 py-1 text-[13px] font-extrabold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 transition-colors cursor-pointer disabled:opacity-60 ${getStatusSelectClasses(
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

                      <td className="px-3.5 py-3.5 whitespace-nowrap">
                        {remindCount === 0 ? (
                          teacher.status === '미이행' ? (
                            <span className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-bold text-[#334155]">
                              미발송
                            </span>
                          ) : (
                            <span className="text-sm font-semibold text-slate-400">—</span>
                          )
                        ) : (
                          <div className="space-y-1">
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
                              <div className="text-xs num-tabular font-semibold text-slate-600 pl-0.5">
                                {teacher.lastRemindedAt.slice(5)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-3.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenMemoModal(teacher)}
                            className="group flex-1 min-w-0 text-left flex items-center gap-2 rounded-lg px-2.5 py-1.5 -mx-2 hover:bg-slate-200/60 transition-colors cursor-pointer"
                            title="사유 또는 메모 입력/수정"
                          >
                            <MessageSquareText className="w-4 h-4 text-slate-400 group-hover:text-slate-700 shrink-0" />
                            {teacher.memo ? (
                              <span className="text-sm font-medium text-slate-800 truncate">
                                {teacher.memo}
                              </span>
                            ) : (
                              <span className="text-sm text-slate-500">
                                {teacher.status === '제외' ? '제외 사유 입력...' : '메모 추가...'}
                              </span>
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="num-tabular text-[13px] font-semibold text-slate-700">
                          {teacher.updatedAt || '—'}
                        </div>
                        {teacher.updatedBy && (
                          <div className="mt-0.5 text-xs font-medium text-slate-500">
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
          <div className="md:hidden divide-y divide-slate-200/80">
            <div className="flex items-center justify-between px-5 py-3 bg-[#F1F5F9] text-sm font-bold text-[#1E293B]">
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={() => onToggleSelectAll(visibleIds)}
                  className="h-4.5 w-4.5 rounded border-slate-400 text-[#2563EB]"
                />
                <span className="num-tabular">표시된 {filteredTeachers.length}명 전체 선택</span>
              </label>
            </div>

            {filteredTeachers.map((teacher) => {
              const isSelected = selectedSet.has(teacher.id);
              const isSaving = Boolean(savingIds[teacher.id]);
              const remindCount = Number(teacher.remindCount) || 0;
              return (
                <div
                  key={teacher.id}
                  className={`p-5 space-y-3 ${
                    isSelected
                      ? 'bg-blue-50/80'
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
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Footer Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50/80 text-sm text-slate-600">
        <span className="num-tabular font-bold text-slate-800">
          표시 {filteredTeachers.length}명 / {selectedMonth} {teachers.length}명
          {fetchMeta && fetchMeta.rawTotalCount > teachers.length
            ? ` (전체 수신 ${fetchMeta.rawTotalCount}건)`
            : ''}
        </span>
        <span className="hidden sm:inline text-[13px] font-medium text-slate-600">
          상태를 &lsquo;제외&rsquo;로 변경하면 사유(연가·병가·출장·휴직·공용·퇴직 등)를 바로 기록할 수 있습니다.
        </span>
      </div>
    </section>
  );
};
