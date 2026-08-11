import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { backupFilename, createBackup, mergeBackup, parseBackup, previewImport } from '../../data/backupService';
import {
  getCloudSyncState,
  pullAll,
  pushAll,
  sendLoginCode,
  signOutCloud,
  subscribeCloudSync,
  verifyLoginCode
} from '../../data/cloudSyncService';
import { requestPersistentStorage } from '../../data/storageProtection';
import type { BackupEnvelope, ImportPreview, UserSettings, WorkoutRepository } from '../../domain/types';

interface SettingsSheetProps {
  repository: WorkoutRepository;
  settings: UserSettings;
  now: () => Date;
  onClose: () => void;
  onChanged: () => void;
  downloadBackup?: BackupDownloader;
}

export type BackupDownloader = (envelope: BackupEnvelope, date: Date) => Promise<void>;

const readFile = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.addEventListener('load', () => resolve(String(reader.result)));
  reader.addEventListener('error', () => reject(reader.error));
  reader.readAsText(file);
});

const browserDownloadBackup: BackupDownloader = async (envelope, date) => {
  if (typeof URL.createObjectURL !== 'function') throw new Error('DOWNLOAD_UNAVAILABLE');
  const url = URL.createObjectURL(new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = backupFilename(date);
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const storageLabel = (value: boolean | null) => value === true
  ? '持久存储已启用'
  : value === false
    ? '浏览器未授予持久存储'
    : '持久存储状态未知';

const formatInstant = (value: string): string => new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
}).format(new Date(value));

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function CloudSyncGroup({
  repository,
  working,
  onChanged
}: {
  repository: WorkoutRepository;
  working: boolean;
  onChanged: () => void;
}) {
  const state = useSyncExternalStore(subscribeCloudSync, getCloudSyncState, getCloudSyncState);
  const [email, setEmail] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!state.enabled) {
    return (
      <section className="settings-group">
        <h3>云同步</h3>
        <p>未启用。部署时配置云环境后，训练记录会自动同步到云端并在设备间保持一致。</p>
      </section>
    );
  }

  const busyNow = busy || state.phase !== 'idle';

  const sendCode = async () => {
    if (busyNow || email.trim().length === 0) return;
    setBusy(true);
    setFormError(null);
    try {
      await sendLoginCode(email.trim());
      setCodeSent(true);
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const login = async () => {
    if (busyNow || code.trim().length === 0) return;
    setBusy(true);
    setFormError(null);
    try {
      await verifyLoginCode(code.trim(), repository);
      setCode('');
      onChanged();
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const syncNow = async () => {
    if (busyNow) return;
    setBusy(true);
    setFormError(null);
    try {
      await pushAll(repository);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (busyNow) return;
    setBusy(true);
    setFormError(null);
    try {
      await signOutCloud();
    } finally {
      setBusy(false);
    }
  };

  if (state.user) {
    return (
      <section className="settings-group">
        <h3>云同步</h3>
        <p>已登录：{state.user.email}</p>
        <p>{busyNow ? '正在同步…' : state.lastSyncAt ? `最后同步：${formatInstant(state.lastSyncAt)}` : '尚未同步到云端'}</p>
        {state.lastError && <p className="inline-error" role="alert">上次同步失败：{state.lastError}</p>}
        <button className="secondary-button" type="button" disabled={working || busyNow} onClick={() => void syncNow()}>
          {busyNow ? '同步中…' : '立即同步到云端'}
        </button>
        <button className="text-button" type="button" disabled={working || busyNow} onClick={() => void signOut()}>退出登录</button>
      </section>
    );
  }

  return (
    <section className="settings-group">
      <h3>云同步</h3>
      <p>登录同一邮箱账号后，训练记录会保存在云端并在设备间同步。首次使用即注册。</p>
      <label className="text-field-label">
        <span>邮箱</span>
        <input
          className="text-field"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          disabled={busyNow || codeSent}
          placeholder="you@example.com"
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      {!codeSent ? (
        <button className="secondary-button" type="button" disabled={working || busyNow || email.trim().length === 0} onClick={() => void sendCode()}>
          {busyNow ? '发送中…' : '发送验证码'}
        </button>
      ) : (
        <>
          <label className="text-field-label">
            <span>验证码</span>
            <input
              className="text-field"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              disabled={busyNow}
              placeholder="邮箱中的验证码"
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
          <button className="secondary-button" type="button" disabled={working || busyNow || code.trim().length === 0} onClick={() => void login()}>
            {busyNow ? '登录中…' : '登录'}
          </button>
        </>
      )}
      {state.lastError && <p className="inline-error" role="alert">上次操作失败：{state.lastError}</p>}
      {formError && <p className="inline-error" role="alert">{formError}</p>}
    </section>
  );
}

export function SettingsSheet({
  repository,
  settings,
  now,
  onClose,
  onChanged,
  downloadBackup = browserDownloadBackup
}: SettingsSheetProps) {
  const [currentSettings, setCurrentSettings] = useState(settings);
  const [incoming, setIncoming] = useState<BackupEnvelope | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [preImportBackup, setPreImportBackup] = useState<BackupEnvelope | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const background = Array.from(document.body.children)
      .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== backdropRef.current)
      .map((element) => ({
        element,
        inert: element.getAttribute('inert'),
        ariaHidden: element.getAttribute('aria-hidden')
      }));
    for (const item of background) {
      item.element.setAttribute('inert', '');
      item.element.setAttribute('aria-hidden', 'true');
    }
    closeRef.current?.focus();
    return () => {
      mounted.current = false;
      for (const item of background) {
        if (item.inert === null) item.element.removeAttribute('inert');
        else item.element.setAttribute('inert', item.inert);
        if (item.ariaHidden === null) item.element.removeAttribute('aria-hidden');
        else item.element.setAttribute('aria-hidden', item.ariaHidden);
      }
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    if (working) dialogRef.current?.focus();
  }, [working]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (working) {
          event.preventDefault();
          dialogRef.current?.focus();
        } else onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
      ) ?? []).filter((element) => !element.hasAttribute('hidden'));
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (document.activeElement === dialogRef.current) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!dialogRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, working]);

  const protectStorage = async () => {
    setWorking(true);
    setMessage(null);
    try {
      // iOS Safari 上 persist() 可能长时间不返回，超时兜底避免按钮卡死
      const result = await Promise.race([
        requestPersistentStorage(repository),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000))
      ]);
      if (!mounted.current) return;
      setCurrentSettings((value) => ({ ...value, storagePersisted: result }));
      setMessage(storageLabel(result));
      onChanged();
    } catch {
      if (mounted.current) setMessage('无法更新存储保护，请重试。');
    } finally {
      if (mounted.current) setWorking(false);
    }
  };

  const exportNow = async () => {
    setWorking(true);
    setMessage(null);
    try {
      const date = now();
      const exportedAt = date.toISOString();
      const backup = await createBackup(repository, exportedAt);
      if (!mounted.current) return;
      const downloadable = { ...backup, settings: { ...backup.settings, lastBackupAt: exportedAt } };
      await downloadBackup(downloadable, date);
      if (!mounted.current) return;
      await repository.saveSettings(downloadable.settings);
      if (!mounted.current) return;
      setCurrentSettings(downloadable.settings);
      setMessage('备份已下载。');
      onChanged();
    } catch {
      if (mounted.current) setMessage('备份下载失败，请重试。');
    } finally {
      if (mounted.current) setWorking(false);
    }
  };

  const chooseImport = async (file: File | undefined) => {
    if (!file) return;
    setWorking(true);
    setMessage(null);
    setIncoming(null);
    setPreview(null);
    setPreImportBackup(null);
    try {
      const parsed = parseBackup(await readFile(file));
      if (!mounted.current) return;
      const local = await createBackup(repository, now().toISOString());
      if (!mounted.current) return;
      setIncoming(parsed);
      setPreview(previewImport(local, parsed));
    } catch {
      if (mounted.current) {
        setMessage('无法读取这个备份文件，请选择有效的 JSON 备份。');
        if (inputRef.current) inputRef.current.value = '';
      }
    } finally {
      if (mounted.current) setWorking(false);
    }
  };

  const prepareImport = async () => {
    if (!incoming) return;
    setWorking(true);
    setMessage(null);
    try {
      const date = now();
      const exportedAt = date.toISOString();
      const preImport = await createBackup(repository, exportedAt);
      if (!mounted.current) return;
      const downloadable = { ...preImport, settings: { ...preImport.settings, lastBackupAt: exportedAt } };
      await downloadBackup(downloadable, date);
      if (!mounted.current) return;
      setPreImportBackup(downloadable);
      setMessage('导入前备份已下载，请确认保存后继续。');
    } catch {
      if (mounted.current) {
        setPreImportBackup(null);
        setMessage('导入前备份下载失败，尚未写入任何数据。');
      }
    } finally {
      if (mounted.current) setWorking(false);
    }
  };

  const confirmImport = async () => {
    if (!incoming || !preImportBackup) return;
    setWorking(true);
    setMessage(null);
    try {
      await repository.replaceAll(mergeBackup(preImportBackup, incoming));
      if (!mounted.current) return;
      setCurrentSettings(preImportBackup.settings);
      setIncoming(null);
      setPreview(null);
      setPreImportBackup(null);
      if (inputRef.current) inputRef.current.value = '';
      setMessage('导入完成。');
      onChanged();
    } catch {
      if (mounted.current) setMessage('导入未完成，本地数据未被主动清除。请重试。');
    } finally {
      if (mounted.current) setWorking(false);
    }
  };

  const lastBackup = currentSettings.lastBackupAt
    ? new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(currentSettings.lastBackupAt))
    : '尚未备份';

  return createPortal(
    <div ref={backdropRef} className="sheet-backdrop">
      <section ref={dialogRef} className="settings-sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1}>
        <header className="sheet-header">
          <h2 id="settings-title">设置与备份</h2>
          <button ref={closeRef} className="text-button" type="button" disabled={working} onClick={() => { if (!working) onClose(); }}>关闭</button>
        </header>

        <section className="settings-group">
          <h3>本地存储</h3>
          <p>{storageLabel(currentSettings.storagePersisted)}</p>
          <button className="secondary-button" type="button" disabled={working} onClick={() => void protectStorage()}>请求持久存储</button>
        </section>

        <CloudSyncGroup repository={repository} working={working} onChanged={onChanged} />

        <section className="settings-group">
          <h3>备份</h3>
          <p>最近备份：{lastBackup}</p>
          <button className="secondary-button" type="button" disabled={working} onClick={() => void exportNow()}>导出备份</button>
        </section>

        <section className="settings-group">
          <h3>导入</h3>
          <p>选择文件后先预览；确认时会先下载一份导入前备份，再合并写入。</p>
          <label className="file-picker">
            <span>选择备份文件</span>
            <input
              ref={inputRef}
              type="file"
              accept="application/json,.json"
              disabled={working}
              onChange={(event) => void chooseImport(event.target.files?.[0])}
            />
          </label>
          {preview && (
            <div className="import-preview" aria-label="导入预览">
              <span>新增 {preview.add}</span>
              <span>更新 {preview.update}</span>
              <span>跳过 {preview.skip}</span>
            </div>
          )}
          {incoming && (
            <button className="primary-button" type="button" disabled={working || preImportBackup !== null} onClick={() => void prepareImport()}>
              生成导入前备份
            </button>
          )}
          {incoming && preImportBackup && (
            <button className="primary-button" type="button" disabled={working} onClick={() => void confirmImport()}>
              我已保存备份，继续导入
            </button>
          )}
        </section>

        {message && <p className="sheet-message" role="status">{message}</p>}
      </section>
    </div>,
    document.body
  );
}
