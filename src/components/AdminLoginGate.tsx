import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { gasPost, setAdminSession } from '../utils/api.js';

const PIN_FAIL_COUNT_KEY = 'boan_pin_fail_count';
const PIN_LOCK_UNTIL_KEY = 'boan_pin_lock_until';
const MAX_PIN_ATTEMPTS = 5;
const LOCK_DURATION_MS = 3 * 60 * 1000;

interface AdminLoginGateProps {
  onLoginSuccess: () => void;
}

function readStoredFailCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(PIN_FAIL_COUNT_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(MAX_PIN_ATTEMPTS, Math.floor(parsed)) : 0;
  } catch {
    return 0;
  }
}

function readStoredLockUntil(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(PIN_LOCK_UNTIL_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function persistLockState(failCount: number, lockUntil: number): void {
  if (typeof window === 'undefined') return;
  try {
    if (failCount > 0) {
      window.localStorage.setItem(PIN_FAIL_COUNT_KEY, String(failCount));
    } else {
      window.localStorage.removeItem(PIN_FAIL_COUNT_KEY);
    }
    if (lockUntil > 0) {
      window.localStorage.setItem(PIN_LOCK_UNTIL_KEY, String(lockUntil));
    } else {
      window.localStorage.removeItem(PIN_LOCK_UNTIL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function clearStoredLockState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PIN_FAIL_COUNT_KEY);
    window.localStorage.removeItem(PIN_LOCK_UNTIL_KEY);
  } catch {
    // ignore storage errors
  }
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const AdminLoginGate: React.FC<AdminLoginGateProps> = ({ onLoginSuccess }) => {
  const [logoError, setLogoError] = useState(false);
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [failCount, setFailCount] = useState<number>(() => {
    const storedUntil = readStoredLockUntil();
    if (storedUntil > 0 && storedUntil <= Date.now()) {
      clearStoredLockState();
      return 0;
    }
    return readStoredFailCount();
  });
  const [lockUntil, setLockUntil] = useState<number>(() => {
    const storedUntil = readStoredLockUntil();
    if (storedUntil > Date.now()) return storedUntil;
    if (storedUntil > 0) clearStoredLockState();
    return 0;
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const inputRef = useRef<HTMLInputElement>(null);
  const verifyingRef = useRef(false);

  const remainingMs = lockUntil > nowMs ? lockUntil - nowMs : 0;
  const isLocked = remainingMs > 0;
  const remainingSeconds = Math.ceil(remainingMs / 1000);

  // Initial focus
  useEffect(() => {
    if (!isLocked) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isLocked]);

  // 1-second countdown timer while locked
  useEffect(() => {
    if (!lockUntil) return undefined;
    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockUntil) {
        clearStoredLockState();
        setLockUntil(0);
        setFailCount(0);
        setErrorMsg('');
        window.requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [lockUntil]);

  const verifyAdminPin = useCallback(
    async (candidate: string) => {
      if (verifyingRef.current) return;

      const currentUntil = readStoredLockUntil();
      if (currentUntil > Date.now()) {
        setLockUntil(currentUntil);
        setNowMs(Date.now());
        return;
      }

      const trimmed = candidate.trim();
      if (!/^\d{6}$/.test(trimmed)) {
        setErrorMsg('관리자 PIN 6자리를 입력해 주세요.');
        inputRef.current?.focus();
        return;
      }

      verifyingRef.current = true;
      setVerifying(true);
      setErrorMsg('');

      try {
        const res = await gasPost('verifyPin', { pin: trimmed });
        const explicitFailure =
          res?.verified === false ||
          res?.authenticated === false ||
          res?.valid === false ||
          res?.ok === false ||
          res?.status === 'error';
        const verified =
          !explicitFailure &&
          (res?.verified === true ||
            res?.authenticated === true ||
            res?.valid === true ||
            res?.ok === true ||
            res?.status === 'ok');

        if (!verified) {
          const nextFailCount = Math.min(MAX_PIN_ATTEMPTS, readStoredFailCount() + 1);
          setPin('');
          setFailCount(nextFailCount);

          if (nextFailCount >= MAX_PIN_ATTEMPTS) {
            const until = Date.now() + LOCK_DURATION_MS;
            persistLockState(nextFailCount, until);
            setLockUntil(until);
            setNowMs(Date.now());
            setErrorMsg('');
          } else {
            persistLockState(nextFailCount, 0);
            setErrorMsg(`PIN이 일치하지 않습니다. (${nextFailCount}/${MAX_PIN_ATTEMPTS}회 실패)`);
            window.setTimeout(() => {
              inputRef.current?.focus();
            }, 30);
          }
          return;
        }

        clearStoredLockState();
        setFailCount(0);
        setLockUntil(0);
        setAdminSession({
          role: res?.role || '정보실무사',
          verifiedAt: new Date().toISOString(),
        });
        onLoginSuccess();
      } catch (err) {
        setPin('');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : '서버와 통신할 수 없습니다. 잠시 후 다시 시도해 주세요.'
        );
        window.setTimeout(() => {
          inputRef.current?.focus();
        }, 30);
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [onLoginSuccess]
  );

  const handlePinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (verifyingRef.current || isLocked) return;
    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
    setPin(digits);
    if (errorMsg) setErrorMsg('');
    if (digits.length === 6) {
      void verifyAdminPin(digits);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingRef.current || isLocked) return;
    void verifyAdminPin(pin);
  };

  return (
    <div className="relative min-h-dvh w-full overflow-hidden bg-gradient-to-b from-[#0B1220] via-[#0D1628] to-[#0F172A] text-slate-100 flex flex-col items-center justify-center px-4 py-8">
      {/* Subtle atmospheric glow behind center card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[420px] w-[420px] rounded-full bg-sky-500/8 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-md">
        {/* Top Brand Header */}
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="flex items-center justify-center gap-2.5">
            {!logoError ? (
              <img
                src="/boanOn-logo.png"
                alt="보안ON 로고"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-11 w-auto max-w-[140px] object-contain drop-shadow-sm select-none shrink-0"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-lg shadow-sky-500/20">
                <ShieldCheck className="w-6 h-6" strokeWidth={2.3} />
              </div>
            )}
            <span className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-white">
              보안ON
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-slate-400">
            교내 내PC지키미 보안점검 통합 관리
          </p>
        </div>

        {/* Center Dark Login Card */}
        <div className="rounded-2xl bg-[#131C2E]/90 border border-slate-700/60 p-7 sm:p-8 shadow-2xl shadow-black/45 backdrop-blur-md">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400">
            <Lock className="w-6 h-6" strokeWidth={2.1} />
          </div>

          <h1 className="text-xl font-bold text-white text-center tracking-tight">
            보안ON 관리자 확인
          </h1>
          <p className="mt-2 text-sm text-slate-400 text-center leading-relaxed">
            보안ON 관리 화면 진입을 위해 관리자 PIN 6자리를 입력해 주세요.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-login-pin-input"
                className="block text-xs font-semibold text-slate-300 mb-2"
              >
                관리자 PIN 번호 (6자리)
              </label>
              <div className="relative flex items-center">
                <KeyRound
                  className="pointer-events-none absolute left-3.5 w-4 h-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="admin-login-pin-input"
                  ref={inputRef}
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={pin}
                  onChange={handlePinChange}
                  disabled={verifying || isLocked}
                  placeholder="••••••"
                  aria-invalid={Boolean(errorMsg || isLocked)}
                  className={`num-tabular w-full h-12 rounded-xl border bg-[#0B1220]/85 pl-10 pr-11 text-center text-lg font-bold tracking-[0.4em] text-white placeholder:text-slate-600 placeholder:tracking-[0.35em] transition-colors focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
                    isLocked || errorMsg
                      ? 'border-rose-500/70 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/20'
                      : 'border-slate-700/90 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  disabled={isLocked}
                  aria-label={showPin ? 'PIN 숨기기' : 'PIN 보기'}
                  className="absolute right-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800/80 hover:text-slate-200 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isLocked && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="num-tabular">
                  입력 횟수를 초과했습니다. {formatCountdown(remainingSeconds)} 후 다시 시도해 주세요.
                </span>
              </div>
            )}

            {!isLocked && errorMsg && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="num-tabular">{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={verifying || isLocked}
              className="w-full h-12 mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-white font-semibold text-sm shadow-lg shadow-sky-500/20 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {verifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>확인 중...</span>
                </>
              ) : (
                <>
                  <span>확인하고 시작하기</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
