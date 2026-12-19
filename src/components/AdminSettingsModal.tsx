import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileCode2,
  HardDrive,
  KeyRound,
  Link2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react';
import type { PingResult } from '../types/boan';
import {
  DEFAULT_GAS_URL,
  clearAdminSession,
  clearGasUrl,
  gasGet,
  gasPost,
  getGasUrl,
  hasCustomGasUrl,
  isDemoMode,
  resetDemoData,
  resetGasUrlToDefault,
  setGasUrl,
} from '../utils/api.js';
import { copyTextToClipboard } from '../utils/clipboard';
import { MONTHLY_PRIVACY_GAS_SNIPPET } from '../utils/gasPrivacySnippet';

type SettingsTab = 'connection' | 'security';

interface AdminSettingsModalProps {
  open: boolean;
  isAdminAuthed: boolean;
  onClose: () => void;
  onConfigChanged: () => void;
  onLockAdmin: () => void;
  onOpenBackupTab?: () => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

function formatPingTime(iso: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  } catch {
    return iso;
  }
}

export const AdminSettingsModal: React.FC<AdminSettingsModalProps> = ({
  open,
  isAdminAuthed,
  onClose,
  onConfigChanged,
  onLockAdmin,
  onOpenBackupTab,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('connection');

  // GAS URL & Ping state
  const [urlInput, setUrlInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [pingResult, setPingResult] = useState<PingResult | null>(null);
  const [copiedPrivacyGas, setCopiedPrivacyGas] = useState(false);
  const [showPrivacyGasPreview, setShowPrivacyGasPreview] = useState(false);

  // Admin PIN change state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pinSuccess, setPinSuccess] = useState('');

  useEffect(() => {
    if (!open) return;
    setUrlInput(getGasUrl());
    setPingResult(null);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinError('');
    setPinSuccess('');
  }, [open]);

  if (!open) return null;

  const demoActive = isDemoMode();
  const customUrlActive = hasCustomGasUrl();
  const hasDefaultGasUrl = Boolean(DEFAULT_GAS_URL);

  /* ------------------------ Connection / Ping Handlers ---------------------- */

  const handleTestPing = async () => {
    const trimmed = urlInput.trim();
    setTesting(true);
    setPingResult(null);
    const started = performance.now();
    try {
      const res = await gasGet('ping', {}, trimmed);
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const isOk =
        res?.status === 'ok' || (res?.status !== 'error' && res?.ok !== false);
      setPingResult({
        ok: isOk,
        app: res?.app || res?.data?.app || '보안ON',
        timestamp:
          res?.timestamp || res?.time || res?.serverTime || new Date().toISOString(),
        message:
          res?.message ||
          res?.error ||
          (trimmed ? 'GAS 웹 앱 연결에 성공했습니다.' : '데모 모드 응답 정상'),
        demo: Boolean(res?.demo || !trimmed),
        latencyMs,
      });
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      setPingResult({
        ok: false,
        app: '연결 실패',
        timestamp: new Date().toISOString(),
        message:
          err instanceof Error
            ? err.message
            : 'GAS 웹 앱 응답을 확인할 수 없습니다.',
        demo: false,
        latencyMs,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveUrl = () => {
    setGasUrl(urlInput);
    onConfigChanged();
    onNotify(
      urlInput.trim()
        ? 'GAS 웹 앱 URL이 저장되었습니다. 실데이터를 불러옵니다.'
        : '샘플/데모 모드로 전환되었습니다.'
    );
  };

  const handleSwitchToDemo = () => {
    clearGasUrl();
    setUrlInput('');
    setPingResult(null);
    onConfigChanged();
    onNotify('샘플/데모 모드로 전환했습니다.');
  };

  const handleResetToDefaultUrl = () => {
    const restored = resetGasUrlToDefault();
    setUrlInput(restored);
    setPingResult(null);
    onConfigChanged();
    onNotify('기본 고정 GAS 웹 앱 URL로 복원했습니다. 실데이터를 불러옵니다.');
  };

  const handleResetDemo = () => {
    resetDemoData();
    onConfigChanged();
    onNotify('데모 샘플 데이터가 초기 상태로 복원되었습니다.');
  };

  const handleLockClick = () => {
    clearAdminSession();
    onLockAdmin();
    onClose();
  };

  /* --------------------------- Admin PIN Handler ---------------------------- */

  const handleChangeAdminPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    setPinSuccess('');

    const cur = currentPin.trim();
    const next = newPin.trim();
    const conf = confirmPin.trim();

    if (!cur) {
      setPinError('현재 관리자 PIN을 입력해 주세요.');
      return;
    }
    if (!/^\d{6}$/.test(next)) {
      setPinError('새 관리자 PIN은 숫자 6자리로 입력해 주세요.');
      return;
    }
    if (next !== conf) {
      setPinError('새 관리자 PIN과 확인 PIN이 일치하지 않습니다.');
      return;
    }
    if (next === cur) {
      setPinError('현재 PIN과 다른 새 PIN을 입력해 주세요.');
      return;
    }

    setSavingPin(true);
    try {
      const verifyRes = await gasPost('verifyPin', { pin: cur });
      const verified =
        (verifyRes?.status === 'ok' &&
          verifyRes?.valid !== false &&
          verifyRes?.authenticated !== false &&
          verifyRes?.verified !== false) ||
        (verifyRes?.status !== 'error' &&
          verifyRes?.ok !== false &&
          (verifyRes?.authenticated ||
            verifyRes?.verified ||
            verifyRes?.valid ||
            verifyRes?.ok));

      if (!verified) {
        setPinError(
          verifyRes?.message || verifyRes?.error || '현재 관리자 PIN이 일치하지 않습니다.'
        );
        return;
      }

      const updateRes = await gasPost('updateSettings', {
        currentPin: cur,
        newPin: next,
        adminPin: next,
        pin: next,
        actor: '관리자',
      });
      if (updateRes?.status === 'error' || updateRes?.ok === false) {
        throw new Error(
          updateRes?.message || updateRes?.error || '관리자 PIN 변경에 실패했습니다.'
        );
      }

      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinSuccess('관리자 PIN이 변경되었습니다. 다음 인증부터 새 PIN이 적용됩니다.');
      onNotify('관리자 PIN이 안전하게 변경되었습니다.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '관리자 PIN 변경 중 오류가 발생했습니다.';
      setPinError(msg);
      onNotify(msg, 'error');
    } finally {
      setSavingPin(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-settings-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="admin-settings-title" className="text-base font-extrabold text-slate-900">
              관리자 설정
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              GAS 웹 앱 연동 URL과 관리자 PIN · 보안 세션을 관리합니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isAdminAuthed && (
              <button
                type="button"
                onClick={handleLockClick}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                title="관리자 인증 세션 즉시 잠금"
              >
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                세션 잠금
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-5 px-5 pt-3 border-b border-slate-200 bg-slate-50/50 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('connection')}
            className={`inline-flex items-center gap-1.5 pb-2.5 border-b-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'connection'
                ? 'border-[#1D4ED8] text-[#1D4ED8]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            GAS 연결 설정
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`inline-flex items-center gap-1.5 pb-2.5 border-b-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'security'
                ? 'border-[#1D4ED8] text-[#1D4ED8]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            관리자 PIN · 보안
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {activeTab === 'connection' && (
            <>
              {/* 1. GAS URL Configuration & Ping */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    Google Apps Script (GAS) 웹 앱 URL
                  </h3>
                  <span className="text-[11px] font-semibold text-slate-600">
                    {demoActive
                      ? '현재: 샘플/데모 모드'
                      : customUrlActive
                        ? '현재: 관리자 커스텀 URL 연동 중'
                        : '현재: 기본 고정 URL 연동 중'}
                  </span>
                </div>

                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {hasDefaultGasUrl
                    ? '운영 기본 GAS URL이 코드에 고정되어 있으며, 다른 URL을 입력해 저장하면 현재 브라우저에서 덮어쓸 수 있습니다.'
                    : "저장 키: localStorage('boan_on_gas_url') · 운영 배포 시 VITE_DEFAULT_GAS_URL(또는 api.js의 DEFAULT_GAS_URL)에 /exec 주소를 고정하면 새 브라우저에서도 즉시 연동됩니다."}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={testing}
                    onClick={handleTestPing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100/70 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                    {testing ? 'ping 확인 중...' : '연결 테스트 (ping)'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveUrl}
                    className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer"
                  >
                    URL 저장 및 적용
                  </button>
                  {hasDefaultGasUrl && (customUrlActive || demoActive) && (
                    <button
                      type="button"
                      onClick={handleResetToDefaultUrl}
                      className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100/70 cursor-pointer"
                    >
                      기본 URL로 복원
                    </button>
                  )}
                  {!demoActive && (
                    <button
                      type="button"
                      onClick={handleSwitchToDemo}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      데모 모드로 전환
                    </button>
                  )}
                  {demoActive && (
                    <button
                      type="button"
                      onClick={handleResetDemo}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      데모 데이터 초기화
                    </button>
                  )}
                </div>

                {/* Visual Ping Result Panel */}
                {pingResult && (
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      pingResult.ok
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : 'border-rose-200 bg-rose-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          pingResult.ok ? 'text-emerald-800' : 'text-rose-800'
                        }`}
                      >
                        {pingResult.ok ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-600" />
                        )}
                        <span>
                          {pingResult.ok
                            ? pingResult.demo
                              ? '연결 테스트 정상 (데모 모드)'
                              : 'GAS 연결 테스트 성공 (?action=ping)'
                            : 'GAS 연결 테스트 실패'}
                        </span>
                      </div>
                      {pingResult.latencyMs !== undefined && (
                        <span className="font-mono-tabular text-[11px] text-slate-500">
                          {pingResult.latencyMs}ms
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-black/5 text-xs">
                      <div>
                        <div className="text-[11px] text-slate-500">응답 앱 이름</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {pingResult.app}
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <div className="text-[11px] text-slate-500">응답 시각</div>
                        <div className="font-mono-tabular font-medium text-slate-800 mt-0.5">
                          {formatPingTime(pingResult.timestamp)}
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600">{pingResult.message}</p>
                  </div>
                )}
              </section>

              {/* Monthly_Privacy Apps Script (Code.gs) Sync Snippet */}
              <section className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 px-4 py-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileCode2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed text-slate-700">
                      <span className="font-bold text-slate-900">
                        Monthly_Privacy 시트 연동용 Apps Script (Code.gs)
                      </span>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        구글 시트에 <code className="font-semibold text-indigo-800">Monthly_Privacy</code> 탭 자동 생성·CRUD·백업 복원을 활성화하려면 아래 코드를 Code.gs에 추가한 뒤 새 버전으로 재배포해 주세요.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowPrivacyGasPreview((prev) => !prev)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      {showPrivacyGasPreview ? '코드 접기' : '코드 보기'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextToClipboard(MONTHLY_PRIVACY_GAS_SNIPPET);
                        if (ok) {
                          setCopiedPrivacyGas(true);
                          setTimeout(() => setCopiedPrivacyGas(false), 2200);
                          onNotify('Monthly_Privacy 연동용 Code.gs 코드가 복사되었습니다.');
                        } else {
                          onNotify('클립보드 복사가 차단되었습니다. [코드 보기]에서 직접 복사해 주세요.', 'error');
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 cursor-pointer whitespace-nowrap"
                    >
                      {copiedPrivacyGas ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          복사됨
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="w-3.5 h-3.5" />
                          Code.gs 코드 복사
                        </>
                      )}
                    </button>
                  </div>
                </div>
                {showPrivacyGasPreview && (
                  <pre className="max-h-52 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100 font-mono select-all">
                    {MONTHLY_PRIVACY_GAS_SNIPPET}
                  </pre>
                )}
              </section>

              {/* Unified Backup Tab Shortcut Notice */}
              {onOpenBackupTab && (
                <section className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <HardDrive className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed text-slate-600">
                      <span className="font-bold text-slate-900">
                        백업 · 복원 기능은 메인 [백업&amp;복원] 탭으로 통합되었습니다.
                      </span>{' '}
                      Drive 백업 생성·복원과 로컬 JSON 내보내기/불러오기는 전용 탭에서 이용할 수 있습니다.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBackupTab();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    백업&amp;복원 탭 열기
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </section>
              )}
            </>
          )}

          {activeTab === 'security' && (
            <>
              {/* Admin PIN Change Form */}
              <section className="space-y-3.5">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    관리자 PIN 변경
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                    기준 명단 관리 및 관리자 설정 진입 시 사용하는 PIN 번호를 변경합니다.
                    {demoActive
                      ? ' (현재 데모 모드에서는 브라우저 로컬 설정에 저장됩니다.)'
                      : ' (현재 PIN 확인 후 GAS 서버 설정으로 안전하게 반영됩니다.)'}
                  </p>
                </div>

                <form onSubmit={handleChangeAdminPin} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor="settings-current-pin"
                        className="block text-[11px] font-bold text-slate-700 mb-1"
                      >
                        현재 PIN
                      </label>
                      <input
                        id="settings-current-pin"
                        type="password"
                        inputMode="numeric"
                        autoComplete="current-password"
                        maxLength={6}
                        value={currentPin}
                        onChange={(e) => {
                          setCurrentPin(e.target.value);
                          setPinError('');
                          setPinSuccess('');
                        }}
                        placeholder="현재 PIN 입력"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono-tabular tracking-[0.25em] text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="settings-new-pin"
                        className="block text-[11px] font-bold text-slate-700 mb-1"
                      >
                        새 PIN (6자리)
                      </label>
                      <input
                        id="settings-new-pin"
                        type="password"
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={6}
                        value={newPin}
                        onChange={(e) => {
                          setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                          setPinError('');
                          setPinSuccess('');
                        }}
                        placeholder="새 PIN 6자리 입력"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono-tabular tracking-[0.25em] text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="settings-confirm-pin"
                        className="block text-[11px] font-bold text-slate-700 mb-1"
                      >
                        새 PIN 확인
                      </label>
                      <input
                        id="settings-confirm-pin"
                        type="password"
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={6}
                        value={confirmPin}
                        onChange={(e) => {
                          setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                          setPinError('');
                          setPinSuccess('');
                        }}
                        placeholder="새 PIN 6자리 다시 입력"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono-tabular tracking-[0.25em] text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                  </div>

                  {pinError && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{pinError}</span>
                    </div>
                  )}

                  {pinSuccess && (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{pinSuccess}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={savingPin}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {savingPin ? 'PIN 변경 저장 중...' : '관리자 PIN 변경 저장'}
                    </button>
                  </div>
                </form>
              </section>

              <hr className="border-slate-100" />

              {/* Session Security Panel */}
              <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-slate-600" />
                    관리자 인증 세션 보안
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {isAdminAuthed
                      ? '현재 브라우저 탭에서 관리자 세션이 활성화되어 있습니다. 공용 PC에서는 자리 비우기 전 [세션 즉시 잠금]을 권장합니다.'
                      : '현재 관리자 세션이 잠겨 있습니다.'}
                  </p>
                </div>
                {isAdminAuthed && (
                  <button
                    type="button"
                    onClick={handleLockClick}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-slate-600" />
                    로그아웃 (세션 잠금)
                  </button>
                )}
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 shrink-0">
          <span className="text-[11px] text-slate-500">
            {isAdminAuthed
              ? '관리자 로그인 유지 중 · 공용 PC에서는 작업 후 [로그아웃]을 권장합니다.'
              : '관리자 미인증 상태'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};
