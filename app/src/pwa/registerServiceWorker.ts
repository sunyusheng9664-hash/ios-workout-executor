export interface ServiceWorkerRegistrationOptions {
  immediate: true;
  onOfflineReady: () => void;
  onNeedRefresh: () => void;
}

export type RegisterServiceWorker = (
  options: ServiceWorkerRegistrationOptions
) => (reloadPage?: boolean) => Promise<void>;

export interface PwaState {
  offlineReady: boolean;
  needRefresh: boolean;
  serviceWorkerReady: boolean;
  online: boolean;
}

export interface PwaController {
  getSnapshot: () => PwaState;
  subscribe: (listener: () => void) => () => void;
  register: (registerSW: RegisterServiceWorker) => void;
  applyUpdate: () => Promise<void>;
}

const browserOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

const browserHasController = (): boolean =>
  typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller);

export function createPwaController(): PwaController {
  let state: PwaState = {
    offlineReady: false,
    needRefresh: false,
    serviceWorkerReady: browserHasController(),
    online: browserOnline()
  };
  let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
  const listeners = new Set<() => void>();

  const setState = (next: Partial<PwaState>) => {
    const candidate = { ...state, ...next };
    if (
      candidate.offlineReady === state.offlineReady
      && candidate.needRefresh === state.needRefresh
      && candidate.serviceWorkerReady === state.serviceWorkerReady
      && candidate.online === state.online
    ) return;
    state = candidate;
    listeners.forEach((listener) => listener());
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => setState({ online: true }));
    window.addEventListener('offline', () => setState({ online: false }));
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    register(registerSW) {
      updateSW = registerSW({
        immediate: true,
        onOfflineReady: () => setState({ offlineReady: true, serviceWorkerReady: true }),
        onNeedRefresh: () => setState({ needRefresh: true })
      });

      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.ready) {
        void navigator.serviceWorker.ready
          .then(() => setState({ serviceWorkerReady: true }))
          .catch(() => undefined);
      }
    },
    async applyUpdate() {
      if (!updateSW) throw new Error('SERVICE_WORKER_NOT_REGISTERED');
      await updateSW(true);
    }
  };
}

export const pwaController = createPwaController();

export function registerServiceWorker(registerSW: RegisterServiceWorker): void {
  pwaController.register(registerSW);
}
