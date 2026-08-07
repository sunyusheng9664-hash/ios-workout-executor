import { useRef, useState } from 'react';
import { backupFilename, createBackup, mergeBackup, parseBackup, previewImport } from '../../data/backupService';
import { requestPersistentStorage } from '../../data/storageProtection';
import type { BackupEnvelope, ImportPreview, UserSettings, WorkoutRepository } from '../../domain/types';

interface SettingsSheetProps {
  repository: WorkoutRepository;
  settings: UserSettings;
  now: () => Date;
  onClose: () => void;
  onChanged: () => void;
}

const readFile = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.addEventListener('load', () => resolve(String(reader.result)));
  reader.addEventListener('error', () => reject(reader.error));
  reader.readAsText(file);
});

const downloadBackup = (envelope: BackupEnvelope, date: Date) => {
  if (typeof URL.createObjectURL !== 'function') throw new Error('DOWNLOAD_UNAVAILABLE');
  const url = URL.createObjectURL(new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = backupFilename(date);
  anchor.click();
  URL.revokeObjectURL(url);
};

const storageLabel = (value: boolean | null) => value === true
  ? '持久存储已启用'
  : value === false
    ? '浏览器未授予持久存储'
    : '持久存储状态未知';

export function SettingsSheet({ repository, settings, now, onClose, onChanged }: SettingsSheetProps) {
  const [currentSettings, setCurrentSettings] = useState(settings);
  const [incoming, setIncoming] = useState<BackupEnvelope | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const protectStorage = async () => {
    setWorking(true);
    setMessage(null);
    try {
      const result = await requestPersistentStorage(repository);
      setCurrentSettings((value) => ({ ...value, storagePersisted: result }));
      setMessage(storageLabel(result));
      onChanged();
    } catch {
      setMessage('无法更新存储保护，请重试。');
    } finally {
      setWorking(false);
    }
  };

  const exportNow = async () => {
    setWorking(true);
    setMessage(null);
    try {
      const date = now();
      const exportedAt = date.toISOString();
      const backup = await createBackup(repository, exportedAt);
      const downloadable = { ...backup, settings: { ...backup.settings, lastBackupAt: exportedAt } };
      downloadBackup(downloadable, date);
      await repository.saveSettings(downloadable.settings);
      setCurrentSettings(downloadable.settings);
      setMessage('备份已下载。');
      onChanged();
    } catch {
      setMessage('备份下载失败，请重试。');
    } finally {
      setWorking(false);
    }
  };

  const chooseImport = async (file: File | undefined) => {
    if (!file) return;
    setWorking(true);
    setMessage(null);
    setIncoming(null);
    setPreview(null);
    try {
      const parsed = parseBackup(await readFile(file));
      const local = await createBackup(repository, now().toISOString());
      setIncoming(parsed);
      setPreview(previewImport(local, parsed));
    } catch {
      setMessage('无法读取这个备份文件，请选择有效的 JSON 备份。');
      if (inputRef.current) inputRef.current.value = '';
    } finally {
      setWorking(false);
    }
  };

  const confirmImport = async () => {
    if (!incoming) return;
    setWorking(true);
    setMessage(null);
    try {
      const date = now();
      const exportedAt = date.toISOString();
      const preImport = await createBackup(repository, exportedAt);
      const downloadable = { ...preImport, settings: { ...preImport.settings, lastBackupAt: exportedAt } };
      downloadBackup(downloadable, date);
      await repository.replaceAll(mergeBackup(downloadable, incoming));
      setCurrentSettings(downloadable.settings);
      setIncoming(null);
      setPreview(null);
      if (inputRef.current) inputRef.current.value = '';
      setMessage('导入完成，导入前备份已下载。');
      onChanged();
    } catch {
      setMessage('导入未完成，本地数据未被主动清除。请重试。');
    } finally {
      setWorking(false);
    }
  };

  const lastBackup = currentSettings.lastBackupAt
    ? new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(currentSettings.lastBackupAt))
    : '尚未备份';

  return (
    <div className="sheet-backdrop">
      <section className="settings-sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header className="sheet-header">
          <h2 id="settings-title">设置与备份</h2>
          <button className="text-button" type="button" onClick={onClose}>关闭</button>
        </header>

        <section className="settings-group">
          <h3>本地存储</h3>
          <p>{storageLabel(currentSettings.storagePersisted)}</p>
          <button className="secondary-button" type="button" disabled={working} onClick={() => void protectStorage()}>请求持久存储</button>
        </section>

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
            <button className="primary-button" type="button" disabled={working} onClick={() => void confirmImport()}>
              确认导入
            </button>
          )}
        </section>

        {message && <p className="sheet-message" role="status">{message}</p>}
      </section>
    </div>
  );
}
