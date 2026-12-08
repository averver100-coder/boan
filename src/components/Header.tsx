import React, { useState } from 'react';
import { Calendar, Lock, Settings, ShieldCheck } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeTab?: 'teacher' | 'student' | 'privacy' | 'stats' | 'backup' | 'audit';
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  selectedQuarter: string;
  onChangeQuarter: (quarter: string) => void;
  onOpenSettings: () => void;
  onLockAdmin: () => void;
  isAdminAuthed: boolean;
}

function buildQuarterOptions(baseYear: number): string[] {
  const years = [baseYear - 1, baseYear, baseYear + 1];
  const options: string[] = [];
  years.forEach((y) => {
    [1, 2, 3, 4].forEach((q) => {
      options.push(`${y}-${q}Q`);
    });
  });
  return options;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab = 'teacher',
  selectedMonth,
  onChangeMonth,
  selectedQuarter,
  onChangeQuarter,
  onOpenSettings,
  onLockAdmin,
  isAdminAuthed,
}) => {
  const [logoError, setLogoError] = useState(false);
  const currentYear = Number(selectedMonth.slice(0, 4)) || new Date().getFullYear();
  const quarterOptions = buildQuarterOptions(currentYear);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-2xs">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-7">
        <div className="flex h-[68px] items-center justify-between gap-3 sm:gap-4">
          {/* Left Group: Brand + Period Selectors */}
          <div className="flex items-center gap-3.5 lg:gap-5 min-w-0">
            {/* Brand Zone */}
            <div className="flex items-center gap-2.5 shrink-0">
              {!logoError ? (
                <img
                  src="/boanOn-logo.png"
                  alt="보안ON 로고"
                  onError={() => setLogoError(true)}
                  className="h-10 sm:h-11 w-auto max-w-[148px] object-contain drop-shadow-2xs select-none shrink-0"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#4F46E5] text-white shadow-sm shrink-0">
                  <ShieldCheck className="w-5 h-5" strokeWidth={2.3} />
                </div>
              )}
              <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
                보안ON
              </span>
            </div>

            <div className="hidden lg:block h-6 w-px bg-slate-200 shrink-0" aria-hidden="true" />

            {/* Period Selectors (Desktop inline) */}
            <div className="hidden lg:flex items-center gap-2 shrink-0">
              <label
                className={`flex items-center gap-2 h-10 rounded-xl border px-3 text-[13px] transition-colors ${
                  activeTab === 'teacher' ||
                  activeTab === 'privacy' ||
                  activeTab === 'stats' ||
                  activeTab === 'backup'
                    ? 'border-blue-200 bg-blue-50/70 text-blue-900 focus-within:border-[#2563EB] focus-within:bg-white'
                    : 'border-slate-200 bg-slate-50/80 text-slate-700 focus-within:border-blue-500 focus-within:bg-white'
                }`}
              >
                <Calendar
                  className={`w-4 h-4 shrink-0 ${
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
                  value={selectedMonth}
                  onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
                  aria-label="기준 월 선택"
                  className="num-tabular bg-transparent text-sm font-extrabold text-slate-900 focus:outline-none cursor-pointer"
                />
              </label>

              <label
                className={`flex items-center gap-2 h-10 rounded-xl border px-3 text-[13px] transition-colors ${
                  activeTab === 'student' || activeTab === 'stats' || activeTab === 'backup'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 focus-within:border-[#059669] focus-within:bg-white'
                    : 'border-slate-200 bg-slate-50/80 text-slate-700 focus-within:border-emerald-500 focus-within:bg-white'
                }`}
              >
                <span className="font-semibold text-slate-600 whitespace-nowrap">기준 분기</span>
                <select
                  value={selectedQuarter}
                  onChange={(e) => onChangeQuarter(e.target.value)}
                  aria-label="기준 분기 선택"
                  className="num-tabular bg-transparent text-sm font-extrabold text-slate-900 focus:outline-none cursor-pointer pr-0.5"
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

          {/* Right Management Actions (Unified h-10 rhythm) */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenSettings}
              className={`inline-flex items-center gap-1.5 h-10 rounded-xl border px-3.5 text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs ${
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
                className="inline-flex items-center gap-1.5 h-10 rounded-xl border border-slate-300 bg-slate-100 px-3 text-[13px] font-bold text-slate-700 hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="관리자 인증 잠금"
                aria-label="관리자 인증 잠금"
              >
                <Lock className="w-4 h-4 text-slate-600 shrink-0" />
                <span className="hidden md:inline">잠금</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
