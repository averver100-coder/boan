import { registerSW } from 'virtual:pwa-register';

export interface PwaRuntimeState {
  supported: boolean;
  registered: boolean;
  offlineReady: boolean;
  needRefresh: boolean;
  error: string;
}

let state: PwaRuntimeState = {
  supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  registered: false,
  offlineReady: false,
  needRefresh: false,
  error: '',
};

const listeners = new Set<(s: PwaRuntimeState) => void>();

function emit() {
  listeners.forEach((fn) => fn({ ...state }));
}

export function getPwaRuntimeState(): PwaRuntimeState {
  return { ...state };
}

export function subscribePwaRuntimeState(listener: (s: PwaRuntimeState) => void): () => void {
  listeners.add(listener);
  listener({ ...state });
  return () => {
    listeners.delete(listener);
  };
}

let initialized = false;

export function initPwaServiceWorker() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (!('serviceWorker' in navigator)) {
    state = { ...state, supported: false };
    emit();
    return;
  }

  try {
    registerSW({
      immediate: true,
      onRegisteredSW() {
        state = { ...state, registered: true, error: '' };
        emit();
      },
      onOfflineReady() {
        state = { ...state, registered: true, offlineReady: true, error: '' };
        emit();
      },
      onNeedRefresh() {
        state = { ...state, needRefresh: true };
        emit();
      },
      onRegisterError(err: unknown) {
        state = {
          ...state,
          error: err instanceof Error ? err.message : '서비스워커 등록 중 안내가 발생했습니다.',
        };
        emit();
      },
    });
  } catch (err) {
    state = {
      ...state,
      error: err instanceof Error ? err.message : '서비스워커 초기화를 건너뛰었습니다.',
    };
    emit();
  }
}
