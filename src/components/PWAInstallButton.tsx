import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!showGuideModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuideModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuideModal]);

  // Already running as an installed standalone PWA -> suppress install button
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      setInstalling(true);
      try {
        await install();
      } finally {
        setInstalling(false);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const detectedPlatform: 'ios' | 'android' | 'pc' = isIOS
    ? 'ios'
    : isAndroid
      ? 'android'
      : 'pc';

  const guideSections: Array<{
    id: 'pc' | 'ios' | 'android';
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    steps: React.ReactNode[];
  }> = [
    {
      id: 'pc',
      title: 'PC 브라우저 (Chrome · Edge)',
      subtitle: '바탕화면·작업표시줄 바로가기 앱으로 실행',
      icon: <Monitor className="w-4 h-4 text-[#2563EB]" />,
      steps: [
        <>
          주소창 오른쪽 끝에 나타나는 <strong>설치 아이콘(모니터+화살표)</strong>을 클릭하세요.
        </>,
        <>
          아이콘이 보이지 않으면 브라우저 우측 상단 <strong>메뉴(⋮)</strong> →{' '}
          <strong>전송, 저장 및 공유(또는 앱)</strong> → <strong>&lsquo;보안ON&rsquo; 설치</strong>를 선택하세요.
        </>,
      ],
    },
    {
      id: 'ios',
      title: 'iPhone · iPad (Safari)',
      subtitle: '홈 화면에 보안ON 앱 아이콘 추가',
      icon: <Share className="w-4 h-4 text-[#2563EB]" />,
      steps: [
        <>
          Safari 하단 또는 상단의 <strong>공유(□↑)</strong> 버튼을 탭하세요.
        </>,
        <>
          메뉴를 아래로 내려 <strong>&lsquo;홈 화면에 추가&rsquo;</strong>를 선택한 뒤 우측 상단{' '}
          <strong>추가</strong>를 누르세요.
        </>,
      ],
    },
    {
      id: 'android',
      title: 'Android (Chrome · 삼성 인터넷)',
      subtitle: '홈 화면 및 앱 서랍에 단독 앱 설치',
      icon: <Smartphone className="w-4 h-4 text-[#059669]" />,
      steps: [
        <>
          브라우저 우측 상단 <strong>메뉴(⋮)</strong> 버튼을 탭하세요.
        </>,
        <>
          <strong>&lsquo;앱 설치&rsquo;</strong> 또는 <strong>&lsquo;홈 화면에 추가&rsquo;</strong>를
          선택해 설치를 완료하세요.
        </>,
      ],
    },
  ];

  // Put the user's detected device section first
  const orderedSections = [
    ...guideSections.filter((s) => s.id === detectedPlatform),
    ...guideSections.filter((s) => s.id !== detectedPlatform),
  ];

  const modalNode =
    showGuideModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuideModal(false);
            }}
          >
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-blue-50/80 via-white to-white shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white ring-1 ring-slate-200 shadow-2xs p-1 shrink-0">
                    <img
                      src="/boanOn-logo.png"
                      alt="보안ON"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="pwa-install-guide-title"
                      className="text-base font-extrabold text-slate-900 truncate"
                    >
                      보안ON 앱 설치 안내 (PC · 모바일)
                    </h3>
                    <p className="text-xs font-medium text-slate-600 mt-0.5">
                      기기별 설치 방법으로 홈 화면·바탕화면에 앱처럼 바로 실행하세요.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  aria-label="닫기"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
                {orderedSections.map((section) => {
                  const isCurrent = section.id === detectedPlatform;
                  return (
                    <div
                      key={section.id}
                      className={`rounded-xl border p-4 space-y-2.5 ${
                        isCurrent
                          ? 'border-blue-300 bg-blue-50/50'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {section.icon}
                          <span className="text-sm font-extrabold text-slate-900">
                            {section.title}
                          </span>
                        </div>
                        {isCurrent && (
                          <span className="rounded-full bg-[#2563EB] px-2.5 py-0.5 text-[11px] font-bold text-white whitespace-nowrap">
                            현재 기기
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-slate-500">{section.subtitle}</p>
                      <ol className="space-y-1.5 text-[13px] text-slate-700 list-decimal list-inside leading-relaxed">
                        {section.steps.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  );
                })}

                <p className="text-xs text-slate-500 leading-relaxed px-1">
                  Chrome·Edge 등 지원 브라우저에서 운영 주소(HTTPS)로 직접 접속하면 버튼 클릭 시
                  자동 설치 창이 바로 표시됩니다.
                </p>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="min-h-[40px] rounded-xl bg-slate-900 px-5 py-2 text-sm font-bold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  확인
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        disabled={installing}
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 h-9 sm:h-10 rounded-xl border border-blue-200 bg-blue-50 px-2.5 sm:px-3.5 text-[13px] font-bold text-[#2563EB] hover:bg-blue-100 hover:border-blue-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs disabled:opacity-60"
        title={
          isInstallable
            ? '보안ON 앱 바로 설치'
            : 'PC 및 모바일 앱 설치 방법 안내'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">
          {installing ? '설치 준비 중...' : '앱 설치(PC/모바일)'}
        </span>
        <span className="sm:hidden">{installing ? '설치 중...' : '앱 설치'}</span>
      </button>
      {modalNode}
    </>
  );
};
