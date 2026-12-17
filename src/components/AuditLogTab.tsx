import React, { useMemo, useState } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import type { AuditCategory, AuditLogRecord } from '../types/boan';

interface AuditLogTabProps {
  logs: AuditLogRecord[];
  loading: boolean;
  onRefresh: () => void;
  onNotify: (message: string) => void;
  scrollContainerRef?: (el: HTMLElement | null) => void;
}

const CATEGORIES: Array<'전체' | AuditCategory> = [
  '전체',
  '교사망',
  '학생망',
  '개인정보',
  '마스터',
  '백업/복원',
  '인증',
];

function getCategoryBadgeClass(category: AuditCategory): string {
  switch (category) {
    case '교사망':
      return 'border-blue-200 bg-blue-50 text-[#2563EB]';
    case '학생망':
      return 'border-emerald-200 bg-emerald-50 text-[#059669]';
    case '개인정보':
      return 'border-violet-200 bg-violet-50 text-violet-700';
    case '마스터':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    case '백업/복원':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case '인증':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    default:
      return 'border-slate-300 bg-slate-100 text-[#334155]';
  }
}

export const AuditLogTab: React.FC<AuditLogTabProps> = ({
  logs,
  loading,
  onRefresh,
  onNotify,
  scrollContainerRef,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'전체' | AuditCategory>('전체');
  const [searchQuery, setSearchQuery] = useState('');

  const counts = useMemo(() => {
    const map: Record<string, number> = { 전체: logs.length };
    logs.forEach((l) => {
      map[l.category] = (map[l.category] || 0) + 1;
    });
    return map;
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (categoryFilter !== '전체' && log.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.actor.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.detail.toLowerCase().includes(q) ||
        log.timestamp.toLowerCase().includes(q)
      );
    });
  }, [logs, categoryFilter, searchQuery]);

  const handleExportCsv = () => {
    const headers = ['시각', '수행자', '구분', '작업', '대상', '상세'];
    const escapeCsv = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const rows = filteredLogs.map((l) =>
      [l.timestamp, l.actor, l.category, l.action, l.target, l.detail]
        .map(escapeCsv)
        .join(',')
    );
    const bomCsv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([bomCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `보안ON_감사로그_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('감사로그 CSV 파일이 다운로드되었습니다.');
  };

  return (
    <section
      aria-label="감사로그 조회"
      className="w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white shadow-xs"
    >
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 rounded-t-2xl bg-white">
        <div
          className="flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl border border-slate-200/80 overflow-x-auto"
          role="tablist"
          aria-label="감사로그 구분 필터"
        >
          {CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            const count = counts[cat] || 0;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryFilter(cat)}
                className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-white/75'
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`inline-flex items-center justify-center min-w-[24px] rounded-full px-2 py-0.5 text-xs font-extrabold num-tabular ${
                    active
                      ? 'bg-white/20 text-white'
                      : count === 0
                        ? 'bg-slate-200/80 text-[#334155]'
                        : 'bg-slate-200 text-slate-900'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 lg:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="수행자, 작업, 대상, 상세 검색"
              aria-label="감사로그 검색"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-slate-700 focus:ring-2 focus:ring-slate-700/15 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                aria-label="검색어 지우기"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span className="hidden sm:inline">CSV 내보내기</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer disabled:opacity-50"
            title="감사로그 새로고침"
            aria-label="감사로그 새로고침"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Log Content — Unified Scroll */}
      <div ref={scrollContainerRef} className="w-full min-w-0">
      {loading ? (
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4 px-5 py-4 animate-pulse">
              <div className="h-5 w-36 bg-slate-100 rounded" />
              <div className="h-5 w-24 bg-slate-200 rounded" />
              <div className="h-6 w-32 bg-slate-100 rounded-full" />
              <div className="h-5 flex-1 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="px-6 py-14 text-center space-y-2">
          <p className="text-base font-bold text-slate-900">
            조건에 해당하는 감사로그가 없습니다.
          </p>
          <p className="text-sm text-slate-600">
            교사망 상태 변경, 학생망 점검, 마스터 저장, 백업/복원 작업 시 자동으로 Audit_Log에 기록됩니다.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table — Inner Scroll + Sticky Column Header */}
          <div className="hidden md:block w-full min-w-0">
            <table className="w-full table-fixed text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F1F5F9] shadow-[inset_0_-2px_0_0_#e2e8f0] text-[13px] font-bold text-[#1E293B]">
                <tr>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[16%] px-4 py-3">시각</th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[12%] px-3 py-3">수행자</th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[22%] px-3 py-3">구분 · 작업</th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-[18%] px-3 py-3">대상</th>
                  <th className="sticky top-0 z-10 bg-[#F1F5F9] w-auto px-4 py-3">상세 내용</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/75 text-sm">
                {filteredLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="min-h-[54px] odd:bg-white even:bg-slate-50/60 hover:bg-slate-100/75 transition-colors"
                  >
                    <td className="px-4 py-3.5 num-tabular text-[13px] font-semibold text-slate-700 truncate">
                      {log.timestamp}
                    </td>
                    <td className="px-3 py-3.5 font-bold text-slate-900 truncate">
                      {log.actor}
                    </td>
                    <td className="px-3 py-3.5 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-extrabold shrink-0 ${getCategoryBadgeClass(
                            log.category
                          )}`}
                        >
                          {log.category}
                        </span>
                        <span className="font-bold text-slate-800 truncate">{log.action}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 font-semibold text-slate-800 truncate">
                      {log.target}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700 leading-relaxed break-words">
                      {log.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile List */}
          <div className="md:hidden divide-y divide-slate-200/80">
            {filteredLogs.map((log) => (
              <div key={log.id} className="p-5 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900 min-w-0">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold shrink-0 ${getCategoryBadgeClass(
                        log.category
                      )}`}
                    >
                      {log.category}
                    </span>
                    <span className="truncate">{log.action}</span>
                  </div>
                  <span className="num-tabular text-xs font-semibold text-slate-600 shrink-0">
                    {log.timestamp}
                  </span>
                </div>
                <div className="text-slate-800 font-semibold">
                  <span>{log.actor}</span>
                  <span className="mx-2 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span>{log.target}</span>
                </div>
                <p className="text-slate-600 leading-relaxed">{log.detail}</p>
              </div>
            ))}
          </div>
        </>
      )}

      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-t border-slate-200 bg-slate-50/80 rounded-b-2xl text-xs sm:text-sm text-slate-600">
        <span className="num-tabular font-bold text-slate-800">
          표시 {filteredLogs.length}건 / 최근 {logs.length}건 (Audit_Log)
        </span>
        <span className="hidden sm:inline text-xs font-medium text-slate-600">
          모든 상태 변경·백업·복원·PIN 인증 이력이 자동 기록됩니다.
        </span>
      </div>
    </section>
  );
};
