import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { UserSettings, WorkoutRecord, WorkoutRepository } from '../../domain/types';
import { SettingsSheet, type BackupDownloader } from './SettingsSheet';

interface HistoryPageProps {
  repository: WorkoutRepository;
  now?: () => Date;
  downloadBackup?: BackupDownloader;
}

const startOfLocalWeek = (date: Date): Date => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = start.getDay();
  start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
  return start;
};

export function HistoryPage({ repository, now = () => new Date(), downloadBackup }: HistoryPageProps) {
  const [records, setRecords] = useState<WorkoutRecord[] | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(() => new URLSearchParams(window.location.search).get('settings') === '1');
  const [error, setError] = useState(false);
  const mounted = useRef(true);
  const loadSequence = useRef(0);

  const load = useCallback(() => {
    const sequence = ++loadSequence.current;
    if (mounted.current) setError(false);
    return Promise.all([repository.getRecords(), repository.getSettings()])
      .then(([nextRecords, nextSettings]) => {
        if (!mounted.current || sequence !== loadSequence.current) return;
        setRecords([...nextRecords].sort((left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt)));
        setSettings(nextSettings);
      })
      .catch(() => {
        if (mounted.current && sequence === loadSequence.current) setError(true);
      });
  }, [repository]);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; };
  }, [load]);

  if (records === null || settings === null) {
    return (
      <section className="page-status">
        {error ? (
          <>
            <p role="alert">历史记录读取失败。</p>
            <button className="secondary-button" type="button" onClick={() => void load()}>重新加载</button>
          </>
        ) : '正在读取训练历史…'}
      </section>
    );
  }

  const weekStart = startOfLocalWeek(now());
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const completedMain = records.filter((record) => record.status === 'completed' && record.snapshot.category === 'main');
  const weeklyMain = completedMain.filter((record) => {
    const date = new Date(record.completedAt);
    return date >= weekStart && date < weekEnd;
  }).length;

  return (
    <Fragment>
    <div
      className="page-stack history-page"
      data-testid="history-surface"
      aria-hidden={settingsOpen ? true : undefined}
      inert={settingsOpen ? true : undefined}
    >
      <header className="page-title title-with-action">
        <div>
          <p className="eyebrow">只统计主训练</p>
          <h2>训练历史</h2>
        </div>
        <button className="text-button" type="button" onClick={() => setSettingsOpen(true)}>设置</button>
      </header>

      <section className="stats-grid" aria-label="训练统计">
        <div className="stat-card">
          <span>本周主训练</span>
          <strong>{weeklyMain}/4</strong>
        </div>
        <div className="stat-card">
          <span>全部完成</span>
          <strong>累计主训练 {completedMain.length} 次</strong>
        </div>
      </section>

      <section aria-label="训练记录">
        <h3 className="list-title">全部记录</h3>
        {records.length === 0 ? <p className="empty-state">还没有训练记录。</p> : (
          <ol className="history-list">
            {records.map((record) => (
              <li key={record.id} className="surface-card history-item">
                <div>
                  <strong>{record.snapshot.title}</strong>
                  <time dateTime={record.completedAt}>{new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(record.completedAt))}</time>
                </div>
                <span className={record.status === 'undone' ? 'status-undone' : 'status-completed'}>
                  {record.status === 'undone' ? '已撤销' : '已完成'}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

    </div>
      {settingsOpen && (
        <SettingsSheet
          repository={repository}
          settings={settings}
          now={now}
          downloadBackup={downloadBackup}
          onClose={() => setSettingsOpen(false)}
          onChanged={() => void load()}
        />
      )}
    </Fragment>
  );
}
