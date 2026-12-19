import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { gasPost, isDemoMode, setAdminSession } from '../utils/api.js';

interface AdminPinGateModalProps {
  open: boolean;
  targetLabel: string;
  onClose: () => void;
  onSuccess: () => void;
}

export const AdminPinGateModal: React.FC<AdminPinGateModalProps> = ({
  open,
  targetLabel,
  onClose,
  onSuccess,
}) => {
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setPin('');
      setErrorMsg('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  if (!open) return null;

  const demo = isDemoMode();

  const verifyPinCode = async (candidate: string) => {
    const cleaned = candidate.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setErrorMsg('관리자 PIN 6자리를 입력해 주세요.');
      return;
    }

    setVerifying(true);
    setErrorMsg('');
    try {
      const res = await gasPost('verifyPin', { pin: cleaned });
      const isSuccess =
        (res?.status === 'ok' &&
          res?.valid !== false &&
          res?.authenticated !== false &&
          res?.verified !== false) ||
        (res?.status !== 'error' &&
          res?.ok !== false &&
          (res?.authenticated || res?.verified || res?.valid || res?.ok));
      if (isSuccess) {
        setAdminSession({ role: res?.role || '정보실무사' });
        setPin('');
        onSuccess();
      } else {
        setErrorMsg(res?.message || res?.error || '관리자 PIN이 일치하지 않습니다.');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'PIN 검증 중 오류가 발생했습니다.'
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying) return;
    await verifyPinCode(pin);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-gate-title"
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8]">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 id="pin-gate-title" className="text-sm font-semibold text-slate-900">
                관리자 PIN 인증
              </h2>
              <p className="text-[11px] text-slate-500">
                {targetLabel} 진입 전 인증이 필요합니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-600 leading-relaxed">
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span>기본 PIN 안내</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              {demo
                ? '현재 데모 모드 기본 PIN은 123456입니다. 인증 성공 시 브라우저 탭이 닫힐 때까지 세션이 유지됩니다.'
                : 'GAS 스크립트 속성에 설정된 관리자 PIN 6자리를 입력하세요. 인증 후 상단 로그아웃 버튼으로 언제든 잠글 수 있습니다.'}
            </p>
          </div>

          <div>
            <label
              htmlFor="admin-pin-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              관리자 PIN 입력 (6자리)
            </label>
            <input
              ref={inputRef}
              id="admin-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={6}
              disabled={verifying}
              value={pin}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                setPin(digits);
                setErrorMsg('');
                if (digits.length === 6 && !verifying) {
                  void verifyPinCode(digits);
                }
              }}
              placeholder="PIN 6자리 입력"
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-mono-tabular text-center tracking-[0.4em] text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-50"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={verifying}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {verifying ? '검증 중...' : '인증 후 열기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
