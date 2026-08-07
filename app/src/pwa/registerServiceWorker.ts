export interface ServiceWorkerRegistrationOptions {
  immediate: true;
  onNeedReload: () => void;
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
  updatePending: boolean;
  reloadReady: boolean;
  manualReloadAvailable: boolean;
}

export interface PwaController {
  getSnapshot: () => PwaState;
  subscribe: (listener: () => void) => () => void;
  register: (registerSW: RegisterServiceWorker) => void;
  beginUpdate: () => boolean;
  cancelUpdate: () => void;
  applyUpdate: () => Promise<void>;
  reloadPage: () => void;
  dispose: () => void;
}

interface PwaControllerOptions {
  reloadPage?: () => void;
}

const browserOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

const browserHasController = (): boolean =>
  typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller);

export function createPwaController(options: PwaControllerOptions = {}): PwaController {
  let state: PwaState = {
    offlineReady: false,
    needRefresh: false,
    serviceWorkerReady: browserHasController(),
    online: browserOnline(),
    updatePending: false,
    reloadReady: false,
    manualReloadAvailable: false
  };
  let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
  let updateAccepted = false;
  let reloadStarted = false;
  let disposed = false;
  const listeners = new Set<() => void>();
  const handleOnline = () => setState({ online: true });
  const handleOffline = () => setState({ online: false });
  const reloadPage = options.reloadPage ?? (() => window.location.reload());

  const setState = (next: Partial<PwaState>) => {
    if (disposed) return;
    const candidate = { ...state, ...next };
    if (
      candidate.offlineReady === state.offlineReady
      && candidate.needRefresh === state.needRefresh
      && candidate.serviceWorkerReady === state.serviceWorkerReady
      && candidate.online === state.online
      && candidate.updatePending === state.updatePending
      && candidate.reloadReady === state.reloadReady
      && candidate.manualReloadAvailable === state.manualReloadAvailable
    ) return;
    state = candidate;
    listeners.forEach((listener) => listener());
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    register(registerSW) {
      if (disposed) throw new Error('PWA_CONTROLLER_DISPOSED');
      updateSW = registerSW({
        immediate: true,
        onNeedReload: () => {
          updateAccepted = true;
          setState({
            needRefresh: true,
            updatePending: true,
            reloadReady: true,
            manualReloadAvailable: false
          });
        },
        onOfflineReady: () => setState({ offlineReady: true, serviceWorkerReady: true }),
        onNeedRefresh: () => setState({ needRefresh: true })
      });

      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.ready) {
        void navigator.serviceWorker.ready
          .then(() => setState({ serviceWorkerReady: true }))
          .catch(() => undefined);
      }
    },
    beginUpdate() {
      if (disposed || state.updatePending) return false;
      setState({ updatePending: true, manualReloadAvailable: false });
      return true;
    },
    cancelUpdate() {
      if (disposed || updateAccepted || state.reloadReady) return;
      setState({ updatePending: false, manualReloadAvailable: false });
    },
    async applyUpdate() {
      if (disposed) throw new Error('PWA_CONTROLLER_DISPOSED');
      if (updateAccepted) return;
      if (!state.updatePending) setState({ updatePending: true });
      if (!updateSW) {
        setState({ updatePending: false });
        throw new Error('SERVICE_WORKER_NOT_REGISTERED');
      }
      updateAccepted = true;
      try {
        await updateSW(true);
        if (!state.reloadReady) setState({ manualReloadAvailable: true });
      } catch (error) {
        updateAccepted = false;
        setState({ updatePending: false, reloadReady: false, manualReloadAvailable: false });
        throw error;
      }
    },
    reloadPage() {
      if (disposed) throw new Error('PWA_CONTROLLER_DISPOSED');
      if (!state.reloadReady && !state.manualReloadAvailable) {
        throw new Error('SERVICE_WORKER_UPDATE_NOT_READY');
      }
      if (reloadStarted) return;
      reloadStarted = true;
      try {
        reloadPage();
      } catch (error) {
        reloadStarted = false;
        throw error;
      }
    },
    dispose() {
      if (disposed) return;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
      listeners.clear();
      disposed = true;
    }
  };
}

export const pwaController = createPwaController();

export function registerServiceWorker(registerSW: RegisterServiceWorker): void {
  pwaController.register(registerSW);
}
