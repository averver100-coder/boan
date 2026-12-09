import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';

interface BackToTopButtonProps {
  /** 내부 명단/목록 스크롤 컨테이너 엘리먼트 */
  scrollContainer: HTMLElement | null;
  /** 스크롤 표시 임계값 (px, 기본 180px) */
  threshold?: number;
  /** 탭 전환 등 변경 시 상단으로 자연스럽게 초기화할 키 */
  resetKey?: string;
  /** resetKey 변경 시 스크롤 자동 초기화 여부 (기본 true) */
  resetOnKeyChange?: boolean;
}

export const BackToTopButton: React.FC<BackToTopButtonProps> = ({
  scrollContainer,
  threshold = 180,
  resetKey,
  resetOnKeyChange = true,
}) => {
  const [visible, setVisible] = useState<boolean>(false);
  const prevResetKeyRef = useRef<string | undefined>(resetKey);

  const syncVisibility = useCallback(() => {
    if (!scrollContainer) {
      setVisible(false);
      return;
    }
    setVisible(scrollContainer.scrollTop >= threshold);
  }, [scrollContainer, threshold]);

  const scrollToTop = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      if (!scrollContainer) return;
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const resolvedBehavior: ScrollBehavior = prefersReduced ? 'auto' : behavior;

      try {
        scrollContainer.scrollTo({ top: 0, behavior: resolvedBehavior });
      } catch {
        scrollContainer.scrollTop = 0;
      }
    },
    [scrollContainer]
  );

  useEffect(() => {
    if (!scrollContainer) {
      setVisible(false);
      return;
    }

    scrollContainer.addEventListener('scroll', syncVisibility, { passive: true });
    window.addEventListener('resize', syncVisibility, { passive: true });
    syncVisibility();

    return () => {
      scrollContainer.removeEventListener('scroll', syncVisibility);
      window.removeEventListener('resize', syncVisibility);
    };
  }, [scrollContainer, syncVisibility]);

  // Reset container scroll cleanly when switching tabs
  useEffect(() => {
    if (!resetOnKeyChange) {
      prevResetKeyRef.current = resetKey;
      return;
    }
    if (prevResetKeyRef.current !== undefined && prevResetKeyRef.current !== resetKey) {
      if (scrollContainer && scrollContainer.scrollTop > 0) {
        scrollContainer.scrollTop = 0;
      }
      setVisible(false);
    }
    prevResetKeyRef.current = resetKey;
  }, [resetKey, resetOnKeyChange, scrollContainer]);

  return (
    <div
      className={`fixed bottom-6 right-6 z-40 transition-all duration-200 ease-out ${
        visible
          ? 'opacity-100 scale-100 translate-y-0'
          : 'opacity-0 scale-90 translate-y-3 pointer-events-none'
      }`}
    >
      <div className="relative group flex items-center">
        {/* Hover / Focus Tooltip */}
        <span
          role="tooltip"
          className="pointer-events-none absolute right-full mr-2.5 whitespace-nowrap rounded-lg bg-slate-900/95 px-2.5 py-1.5 text-xs font-bold text-white shadow-md opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150"
        >
          맨 위로 이동
        </span>

        <button
          type="button"
          onClick={() => scrollToTop('smooth')}
          tabIndex={visible ? 0 : -1}
          aria-hidden={!visible}
          aria-label="맨 위로 이동"
          title="맨 위로 이동"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1E293B] text-white border border-slate-700/80 shadow-lg shadow-slate-900/25 hover:bg-[#0F172A] hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/30 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 transition-all duration-200 cursor-pointer"
        >
          <ArrowUp className="w-5 h-5" strokeWidth={2.6} />
        </button>
      </div>
    </div>
  );
};
