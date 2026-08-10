import { useEffect, useState } from 'react';
import type { UserSettings, WorkoutRepository } from '../domain/types';

interface InstallHelpProps {
  repository: WorkoutRepository;
}

const isStandalone = (): boolean => {
  const displayModeStandalone = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(display-mode: standalone)').matches;
  const navigatorStandalone = typeof navigator !== 'undefined'
    && (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return displayModeStandalone || navigatorStandalone;
};

export function InstallHelp({ repository }: InstallHelpProps) {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const standalone = isStandalone();

  useEffect(() => {
    if (standalone) return;
    let active = true;
    setLoadFailed(false);
    repository.getSettings()
      .then((nextSettings) => {
        if (active) setSettings(nextSettings);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => { active = false; };
  }, [loadAttempt, repository, standalone]);

  if (standalone || settings?.installHelpDismissed) return null;

  if (loadFailed) {
    return (
      <aside className="install-help" aria-label="安装说明">
        <p role="alert">无法读取安装提示设置，请重试。</p>
        <button className="secondary-button" type="button" onClick={() => setLoadAttempt((value) => value + 1)}>
          重试
        </button>
      </aside>
    );
  }

  if (!settings) return null;

  const dismiss = async () => {
    if (saving) return;
    const nextSettings = { ...settings, installHelpDismissed: true };
    setSaving(true);
    setSaveFailed(false);
    try {
      await repository.saveSettings(nextSettings);
      setSettings(nextSettings);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="install-help" aria-label="安装说明">
      <div>
        <strong>添加到主屏幕，训练时打开更方便</strong>
        <p>分享→添加到主屏幕→作为 Web App 打开</p>
        {saveFailed && <p className="inline-error" role="alert">未能保存关闭状态，请重试。</p>}
      </div>
      <button className="text-button" type="button" disabled={saving} onClick={() => void dismiss()}>
        {saving ? '正在保存…' : '不再提示'}
      </button>
    </aside>
  );
}
