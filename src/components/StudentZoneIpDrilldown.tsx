import React, { useMemo, useState } from 'react';
import { Check, FileUp, Search, ShieldOff, X } from 'lucide-react';
import type {
  StudentIpCheckRecord,
  StudentPcStatus,
  StudentZoneRecord,
} from '../types/boan';
import { STUDENT_PASS_SCORE_THRESHOLD } from '../utils/studentIpParser';

interface StudentZoneIpDrilldownProps {
  zone: StudentZoneRecord;
  pcs: StudentIpCheckRecord[];
  saving: boolean;
  onUpdatePcStatus: (
    zone: StudentZoneRecord,
    pc: StudentIpCheckRecord,
    nextStatus: StudentPcStatus
  ) => Promise<void>;
  onTriggerMasterUpload?: () => void;
}

function getPcStatusSelectClass(status: StudentPcStatus): string {
  switch (status) {
    case '이행완료':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80';
    case '점수미달':
      return 'border-violet-300 bg-violet-50 text-violet-700 hover:bg-violet-100/80';
    case '미이행':
      return 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100/80';
    case '제외':
      return 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/70';
  }
}

export const StudentZoneIpDrilldown: React.FC<StudentZoneIpDrilldownProps> = ({
  zone,
  pcs,
  saving,
  onUpdatePcStatus,
  onTriggerMasterUpload,
}) => {
  const [statusFilter, setStatusFilter] = useState<'전체' | StudentPcStatus>('전체');
  const [query, setQuery] = useState<string>('');

  const counts = useMemo(() => {
    let completed = 0;
    let underScore = 0;
    let incomplete = 0;
    let excluded = 0;
    pcs.forEach((p) => {
      if (p.status === '이행완료') completed += 1;
      else if (p.status === '점수미달') underScore += 1;
      else if (p.status === '제외') excluded += 1;
      else incomplete += 1;
    });
    return { total: pcs.length, completed, underScore, incomplete, excluded };
  }, [pcs]);

  const filteredPcs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pcs.filter((p) => {
      if (statusFilter !== '전체' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.ip.toLowerCase().includes(q) ||
        p.computerName.toLowerCase().includes(q) ||
        p.vulnerableItems.some((v) => v.toLowerCase().includes(q))
      );
    });
  }, [pcs, statusFilter, query]);

  if (pcs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          <strong className="text-slate-800">{zone.name}</strong> 구역에 연결된 개별 IP 목록이 아직 없습니다.{' '}
          상단 <strong>[1. 실습실 IP 기준표 업로드]</strong>로 <code className="font-semibold">IP별 실습실 목록.xlsx</code>를 올리면 개별 PC 단위 점검·제외가 가능합니다.
        </div>
        {onTriggerMasterUpload && (
          <button
            type="button"
            onClick={onTriggerMasterUpload}
            className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" />
            실습실 IP 기준표 업로드
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-emerald-200/90 bg-white shadow-2xs overflow-hidden">
      {/* Drilldown Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-200 bg-slate-50/90">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold num-tabular">
          {(
            [
              { id: '전체', label: `전체 ${counts.total}`, active: 'bg-slate-800 text-white border-slate-800', idle: 'bg-white text-slate-700 border-slate-300' },
              { id: '이행완료', label: `이행완료 ${counts.completed}`, active: 'bg-emerald-600 text-white border-emerald-600', idle: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
              { id: '점수미달', label: `점수미달 ${counts.underScore}`, active: 'bg-violet-600 text-white border-violet-600', idle: 'bg-violet-50 text-violet-700 border-violet-300' },
              { id: '미이행', label: `미이행 ${counts.incomplete}`, active: 'bg-rose-600 text-white border-rose-600', idle: 'bg-rose-50 text-rose-700 border-rose-300' },
              { id: '제외', label: `제외 ${counts.excluded}`, active: 'bg-slate-600 text-white border-slate-600', idle: 'bg-slate-100 text-slate-600 border-slate-200' },
            ] as Array<{ id: '전체' | StudentPcStatus; label: string; active: string; idle: string }>
          ).map((chip) => {
            const isSelected = statusFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`h-6 rounded-md border px-2 transition-colors cursor-pointer ${
                  isSelected ? chip.active : `${chip.idle} hover:opacity-85`
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-52">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="IP · PC명 · 취약항목 검색"
            className="w-full h-7 rounded-md border border-slate-300 bg-white pl-7 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="검색어 지우기"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Individual PC Table */}
      <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-100/95 border-b border-slate-200 text-[11px] font-bold text-slate-600">
            <tr>
              <th className="px-3 py-1.5 whitespace-nowrap">IP 주소</th>
              <th className="px-2.5 py-1.5 whitespace-nowrap">컴퓨터 이름</th>
              <th className="px-2.5 py-1.5 w-20 text-right whitespace-nowrap">점수</th>
              <th className="px-2.5 py-1.5 whitespace-nowrap">상태 변경</th>
              <th className="px-2.5 py-1.5">취약 항목 / 메모</th>
              <th className="px-3 py-1.5 w-32 text-right whitespace-nowrap">빠른 처리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredPcs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400 font-medium">
                  조건에 해당하는 PC가 없습니다.
                </td>
              </tr>
            ) : (
              filteredPcs.map((pc) => {
                const isDoneOrExcluded = pc.status === '이행완료' || pc.status === '제외';
                return (
                  <tr
                    key={pc.ip}
                    className={`transition-colors ${
                      pc.status === '점수미달'
                        ? 'bg-violet-50/45 hover:bg-violet-50/80'
                        : isDoneOrExcluded
                          ? 'bg-slate-50/60 hover:bg-slate-100/60'
                          : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-3 py-1.5 num-tabular font-bold text-slate-800 whitespace-nowrap">
                      {pc.ip}
                    </td>
                    <td className="px-2.5 py-1.5 font-semibold text-slate-700 whitespace-nowrap">
                      {pc.computerName || '—'}
                    </td>
                    <td className="px-2.5 py-1.5 text-right num-tabular font-extrabold whitespace-nowrap">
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
                        <span className="text-slate-400 font-medium">—</span>
                      )}
                    </td>
                    <td className="px-2.5 py-1.5 whitespace-nowrap">
                      <select
                        value={pc.status}
                        disabled={saving}
                        onChange={(e) =>
                          onUpdatePcStatus(zone, pc, e.target.value as StudentPcStatus)
                        }
                        aria-label={`${pc.ip} 상태 변경`}
                        className={`h-6 rounded border px-1.5 text-[11px] font-extrabold cursor-pointer disabled:opacity-50 ${getPcStatusSelectClass(
                          pc.status
                        )}`}
                      >
                        <option value="이행완료">이행완료</option>
                        <option value="점수미달">점수미달</option>
                        <option value="미이행">미이행</option>
                        <option value="제외">제외</option>
                      </select>
                    </td>
                    <td className="px-2.5 py-1.5 max-w-[260px]">
                      {pc.vulnerableItems.length > 0 ? (
                        <span
                          className="block truncate font-semibold text-violet-800"
                          title={pc.vulnerableItems.join(', ')}
                        >
                          취약: {pc.vulnerableItems.join(', ')}
                        </span>
                      ) : pc.memo ? (
                        <span className="block truncate text-slate-600" title={pc.memo}>
                          {pc.memo}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {pc.status !== '이행완료' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => onUpdatePcStatus(zone, pc, '이행완료')}
                            className="inline-flex items-center gap-0.5 h-6 rounded bg-[#059669] px-2 text-[11px] font-bold text-white hover:bg-[#047857] cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3 h-3" />
                            완료
                          </button>
                        )}
                        {pc.status !== '제외' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => onUpdatePcStatus(zone, pc, '제외')}
                            className="inline-flex items-center gap-0.5 h-6 rounded border border-slate-300 bg-white px-2 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                          >
                            <ShieldOff className="w-3 h-3" />
                            제외
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
