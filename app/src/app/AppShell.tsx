import { useEffect, useState, useSyncExternalStore } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import type { WorkoutRepository } from '../domain/types';
import { InstallHelp } from '../pwa/InstallHelp';
import { pwaController as defaultPwaController, type PwaController } from '../pwa/registerServiceWorker';

const tabs = [
  { to: '/', label: '今日', end: true },
  { to: '/plan', label: '计划', end: false },
  { to: '/history', label: '历史', end: false }
];

interface AppShellProps {
  repository: WorkoutRepository;
  pwaController?: PwaController;
}

function PwaStatus({ repository, pwaController }: Required<AppShellProps>) {
  const state = useSyncExternalStore(
    pwaController.subscribe,
    pwaController.getSnapshot,
    pwaController.getSnapshot
  );
  const [hasActiveDraft, setHasActiveDraft] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);
  const [updateError, setUpdateError] = useState(false);

  useEffect(() => {
    if (!state.needRefresh) {
      setHasActiveDraft(null);
      return;
    }
    if (state.reloadReady) return;
    let active = true;
    repository.getActiveDraft()
      .then((draft) => {
        if (active) setHasActiveDraft(Boolean(draft));
      })
      .catch(() => {
        if (active) setUpdateError(true);
      });
    return () => { active = false; };
  }, [repository, state.needRefresh, state.reloadReady]);

  useEffect(() => {
    if (!state.reloadReady) return;
    let active = true;
    setChecking(true);
    setUpdateError(false);
    repository.getActiveDraft()
      .then((draft) => {
        if (!active) return;
        setHasActiveDraft(Boolean(draft));
        if (!draft) pwaController.reloadPage();
      })
      .catch(() => {
        if (active) setUpdateError(true);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => { active = false; };
  }, [pwaController, repository, state.reloadReady]);

  const applyUpdate = async () => {
    if (checking || !pwaController.beginUpdate()) return;
    setChecking(true);
    setUpdateError(false);
    try {
      const draft = await repository.getActiveDraft();
      if (draft) {
        setHasActiveDraft(true);
        pwaController.cancelUpdate();
        return;
      }
      setHasActiveDraft(false);
      await pwaController.applyUpdate();
    } catch {
      pwaController.cancelUpdate();
      setUpdateError(true);
    } finally {
      setChecking(false);
    }
  };

  const retryDraftCheck = async () => {
    if (checking) return;
    setChecking(true);
    setUpdateError(false);
    try {
      const draft = await repository.getActiveDraft();
      setHasActiveDraft(Boolean(draft));
      if ((state.reloadReady || state.manualReloadAvailable) && !draft) pwaController.reloadPage();
    } catch {
      setHasActiveDraft(null);
      setUpdateError(true);
    } finally {
      setChecking(false);
    }
  };

  const needsInitialization = !state.online && !state.serviceWorkerReady;
  if (!needsInitialization && !state.offlineReady && !state.needRefresh) return null;

  return (
    <section className="pwa-statuses" aria-label="应用状态">
      {needsInitialization && <p className="pwa-status" role="status">需要先联网完成初始化</p>}
      {state.offlineReady && <p className="pwa-status" role="status">已可离线使用</p>}
      {state.needRefresh && (
        <div className="pwa-update" role="status">
          <div>
            <strong>发现新版本</strong>
            {hasActiveDraft && <p>当前训练不会被中断，完成后再更新。</p>}
            {updateError && <p className="inline-error" role="alert">无法确认训练状态，请稍后重试。</p>}
          </div>
          <button
            className="secondary-button"
            type="button"
            disabled={
              checking
              || hasActiveDraft === true
              || (hasActiveDraft === null && !updateError)
              || (state.updatePending && !state.manualReloadAvailable && !updateError)
            }
            onClick={() => void (
              updateError || state.manualReloadAvailable ? retryDraftCheck() : applyUpdate()
            )}
          >
            {checking
              ? '正在确认…'
              : updateError
                ? '重新确认'
                : hasActiveDraft
                  ? '完成训练后更新'
                  : state.manualReloadAvailable
                    ? '重新载入应用'
                  : state.updatePending
                    ? '等待安全更新…'
                    : hasActiveDraft === null ? '正在确认…' : '立即更新'}
          </button>
        </div>
      )}
    </section>
  );
}

export function AppShell({ repository, pwaController = defaultPwaController }: AppShellProps) {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">私人训练工具</p>
          <h1>训练执行器</h1>
        </div>
      </header>
      <div className="app-notices">
        <PwaStatus repository={repository} pwaController={pwaController} />
        <InstallHelp repository={repository} />
      </div>
      <main className="app-content">
        <Outlet />
      </main>
      <nav className="tab-bar" aria-label="主要导航">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) => isActive ? 'tab-link tab-link-active' : 'tab-link'}
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
