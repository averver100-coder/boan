import React, { useState } from 'react';
import { Calendar, FileText, Loader2, LogOut, Settings, ShieldCheck } from 'lucide-react';
import {
  buildQuarterOptions,
  clampQuarterToMin,
  normalizeSelectedMonth,
} from '../utils/quarterHelper';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeTab?: 'teacher' | 'student' | 'privacy' | 'stats' | 'backup' | 'audit';
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  selectedQuarter: string;
  onChangeQuarter: (quarter: string) => void;
  onOpenReport: () => void;
  onOpenSettings: () => void;
  onLockAdmin: () => void;
  isAdminAuthed: boolean;
  isSyncing?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab = 'teacher',
  selectedMonth,
  onChangeMonth,
  selectedQuarter,
  onChangeQuarter,
  onOpenReport,
  onOpenSettings,
  onLockAdmin,
  isAdminAuthed,
  isSyncing = false,
}) => {
  const [logoError, setLogoError] = useState(false);
  const safeSelectedMonth = normalizeSelectedMonth(selectedMonth);
  const currentYear = Number(safeSelectedMonth.slice(0, 4)) || new Date().getFullYear();
  const safeSelectedQuarter = clampQuarterToMin(selectedQuarter);
  const quarterOptions = buildQuarterOptions(currentYear, safeSelectedQuarter);

  return (
    <header className="w-full overflow-x-hidden bg-white/95 backdrop-blur-md border-b border-slate-200/80">
      <div className="mx-auto w-full max-w-[1280px] px-3 sm:px-5">
        <div className="flex h-[58px] sm:h-[62px] items-center justify-between gap-2 sm:gap-3 min-w-0">
          {/* Left Group: Brand + Period Selectors */}
          <div className="flex items-center gap-2.5 xl:gap-4 min-w-0">
            {/* Brand Zone */}
            <div className="flex items-center gap-2 shrink-0">
              {!logoError ? (
                <img
                  src="/boanOn-logo.png"
                  alt="보안ON 로고"
                  onError={() => setLogoError(true)}
                  className="h-9 sm:h-10 w-auto max-w-[136px] object-contain drop-shadow-2xs select-none shrink-0"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#4F46E5] text-white shadow-sm shrink-0">
                  <ShieldCheck className="w-5 h-5" strokeWidth={2.3} />
                </div>
              )}
              <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
                보안ON
              </span>
            </div>

            <div className="hidden lg:block h-5 w-px bg-slate-200 shrink-0" aria-hidden="true" />

            {/* Period Selectors (Desktop inline) */}
            <div className="hidden lg:flex items-center gap-1.5 xl:gap-2 min-w-0">
              <label
                className={`flex items-center gap-1.5 h-9 rounded-xl border px-2.5 xl:px-3 text-[13px] transition-colors shrink-0 ${
                  activeTab === 'teacher' ||
                  activeTab === 'privacy' ||
                  activeTab === 'stats' ||
                  activeTab === 'backup'
                    ? 'border-blue-200 bg-blue-50/70 text-blue-900 focus-within:border-[#2563EB] focus-within:bg-white'
                    : 'border-slate-200 bg-slate-50/80 text-slate-700 focus-within:border-blue-500 focus-within:bg-white'
                }`}
              >
                <Calendar
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeTab === 'teacher' ||
                    activeTab === 'privacy' ||
                    activeTab === 'stats' ||
                    activeTab === 'backup'
                      ? 'text-[#2563EB]'
                      : 'text-slate-400'
                  }`}
                />
                <span className="font-semibold text-slate-600 whitespace-nowrap">기준 월</span>
                <input
                  type="month"
                  value={safeSelectedMonth}
                  onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
                  aria-label="기준 월 선택"
                  className="num-tabular w-[124px] xl:w-auto bg-transparent text-[13px] xl:text-sm font-extrabold text-slate-900 focus:outline-none cursor-pointer"
                />
              </label>

              <label
                className={`flex items-center gap-1.5 h-9 rounded-xl border px-2.5 xl:px-3 text-[13px] transition-colors shrink-0 ${
                  activeTab === 'student' || activeTab === 'stats' || activeTab === 'backup'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 focus-within:border-[#059669] focus-within:bg-white'
                    : 'border-slate-200 bg-slate-50/80 text-slate-700 focus-within:border-emerald-500 focus-within:bg-white'
                }`}
              >
                <span className="font-semibold text-slate-600 whitespace-nowrap">기준 분기</span>
                <select
                  value={safeSelectedQuarter}
                  onChange={(e) => onChangeQuarter(e.target.value)}
                  aria-label="기준 분기 선택"
                  className="num-tabular bg-transparent text-[13px] xl:text-sm font-extrabold text-slate-900 focus:outline-none cursor-pointer pr-0.5"
                >
                  {quarterOptions.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Right Management Actions (Unified compact rhythm) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isSyncing && (
              <span
                role="status"
                aria-live="polite"
                title="최신 점검 데이터를 백그라운드에서 동기화하는 중입니다"
                className="inline-flex items-center gap-1.5 h-8 sm:h-9 rounded-lg border border-blue-200/80 bg-blue-50/75 px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#2563EB]" />
                <span className="hidden md:inline">동기화 중...</span>
              </span>
            )}
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenReport}
              className="inline-flex items-center gap-1.5 h-9 sm:h-10 rounded-xl border border-emerald-200 bg-emerald-50/80 px-2.5 sm:px-3.5 text-[13px] font-bold text-emerald-800 hover:bg-emerald-100 hover:border-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
              title="교육청·결재 보고용 점검 보고서 미리보기 및 엑셀/PDF 출력"
            >
              <FileText className="w-4 h-4 text-[#059669] shrink-0" />
              <span className="hidden sm:inline">점검 보고서</span>
              <span className="sm:hidden">보고서</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className={`inline-flex items-center gap-1.5 h-9 sm:h-10 rounded-xl border px-2.5 sm:px-3.5 text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs ${
                isAdminAuthed
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 hover:border-slate-400'
              }`}
            >
              <Settings className="w-4 h-4 text-current shrink-0" />
              <span className="hidden sm:inline">관리자 설정</span>
              <span className="sm:hidden">설정</span>
            </button>
            {isAdminAuthed && (
              <button
                type="button"
                onClick={onLockAdmin}
                className="inline-flex items-center gap-1.5 h-9 sm:h-10 rounded-xl border border-slate-300 bg-white px-2.5 sm:px-3 text-[13px] font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                title="로그아웃 (관리자 로그인 화면으로 돌아가기)"
                aria-label="로그아웃"
              >
                <LogOut className="w-4 h-4 text-current shrink-0" />
                <span className="hidden sm:inline">로그아웃</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
