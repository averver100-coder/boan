import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';

interface BackToTopButtonProps {
  /** 스크롤 표시 임계값 (px, 기본 240px) */
  threshold?: number;
  /** 탭 전환 등 변경 시 상단으로 자연스럽게 초기화할 키 */
  resetKey?: string;
  /** resetKey 변경 시 스크롤 자동 초기화 여부 (기본 true) */
  resetOnKeyChange?: boolean;
}

function getWindowScrollTop(): number {
  if (typeof window === 'undefined') return 0;
  return Math.max(
    window.scrollY || 0,
    window.pageYOffset || 0,
    document.documentElement?.scrollTop || 0,
    document.body?.scrollTop || 0
  );
}

function isVerticallyScrollableElement(el: HTMLElement): boolean {
  if (el === document.documentElement || el === document.body) return false;
  if (el.closest('[role="dialog"], [role="alertdialog"]')) return false;
  const style = window.getComputedStyle(el);
  const overflowY = style.overflowY;
  const canScroll =
    overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
  return canScroll && el.scrollHeight > el.clientHeight + 8;
}

function collectAncestorScrollables(startEl: HTMLElement | null): HTMLElement[] {
  const result: HTMLElement[] = [];
  let curr = startEl?.parentElement || null;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    if (isVerticallyScrollableElement(curr)) {
      result.push(curr);
    }
    curr = curr.parentElement;
  }
  const rootEl = document.getElementById('root');
  if (rootEl && isVerticallyScrollableElement(rootEl) && !result.includes(rootEl)) {
    result.push(rootEl);
  }
  return result;
}

export const BackToTopButton: React.FC<BackToTopButtonProps> = ({
  threshold = 240,
  resetKey,
  resetOnKeyChange = true,
}) => {
  const [visible, setVisible] = useState<boolean>(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const trackedContainersRef = useRef<Set<HTMLElement>>(new Set());
  const prevResetKeyRef = useRef<string | undefined>(resetKey);

  const computeCurrentScrollTop = useCallback((): number => {
    let maxTop = getWindowScrollTop();

    // Remove detached elements and check tracked scrollable containers
    trackedContainersRef.current.forEach((el) => {
      if (!el.isConnected) {
        trackedContainersRef.current.delete(el);
        return;
      }
      if (el.scrollTop > maxTop) {
        maxTop = el.scrollTop;
      }
    });

    // Also inspect ancestor containers (for iframe / overflow-y: auto app wrappers)
    const ancestors = collectAncestorScrollables(anchorRef.current);
    ancestors.forEach((el) => {
      trackedContainersRef.current.add(el);
      if (el.scrollTop > maxTop) {
        maxTop = el.scrollTop;
      }
    });

    return maxTop;
  }, []);

  const syncVisibility = useCallback(() => {
    const top = computeCurrentScrollTop();
    setVisible(top >= threshold);
  }, [computeCurrentScrollTop, threshold]);

  const scrollAllToTop = useCallback((behavior: ScrollBehavior = 'smooth') => {
    if (typeof window === 'undefined') return;
    const prefersReduced =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const resolvedBehavior: ScrollBehavior = prefersReduced ? 'auto' : behavior;

    try {
      window.scrollTo({ top: 0, behavior: resolvedBehavior });
    } catch {
      window.scrollTo(0, 0);
    }

    if (document.documentElement && document.documentElement.scrollTop > 0) {
      try {
        document.documentElement.scrollTo({ top: 0, behavior: resolvedBehavior });
      } catch {
        document.documentElement.scrollTop = 0;
      }
    }

    if (document.body && document.body.scrollTop > 0) {
      try {
        document.body.scrollTo({ top: 0, behavior: resolvedBehavior });
      } catch {
        document.body.scrollTop = 0;
      }
    }

    const targets = new Set<HTMLElement>(trackedContainersRef.current);
    collectAncestorScrollables(anchorRef.current).forEach((el) => targets.add(el));

    targets.forEach((el) => {
      if (!el.isConnected || el.scrollTop <= 0) return;
      try {
        el.scrollTo({ top: 0, behavior: resolvedBehavior });
      } catch {
        el.scrollTop = 0;
      }
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleCaptureScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && isVerticallyScrollableElement(target)) {
        trackedContainersRef.current.add(target);
      }
      syncVisibility();
    };

    window.addEventListener('scroll', syncVisibility, { passive: true });
    window.addEventListener('resize', syncVisibility, { passive: true });
    document.addEventListener('scroll', handleCaptureScroll, {
      capture: true,
      passive: true,
    });

    syncVisibility();

    return () => {
      window.removeEventListener('scroll', syncVisibility);
      window.removeEventListener('resize', syncVisibility);
      document.removeEventListener('scroll', handleCaptureScroll, {
        capture: true,
      });
    };
  }, [syncVisibility]);

  // Reset scroll to top cleanly when switching tabs
  useEffect(() => {
    if (!resetOnKeyChange) {
      prevResetKeyRef.current = resetKey;
      return;
    }
    if (prevResetKeyRef.current !== undefined && prevResetKeyRef.current !== resetKey) {
      if (computeCurrentScrollTop() > 0) {
        scrollAllToTop('smooth');
      }
      setVisible(false);
    }
    prevResetKeyRef.current = resetKey;
  }, [resetKey, resetOnKeyChange, computeCurrentScrollTop, scrollAllToTop]);

  return (
    <div
      ref={anchorRef}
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
          onClick={() => scrollAllToTop('smooth')}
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
