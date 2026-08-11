import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { UserSettings, WorkoutRecord, WorkoutRepository } from '../../domain/types';
import { composeWorkout } from '../../domain/composeWorkout';
import { workoutPlanV6 } from '../../domain/workoutPlanV6';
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

const localDateValue = (date: Date): string => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0')
].join('-');

const occurredAtFromLocalInputs = (dateValue: string, timeValue: string): string | null => {
  const [year, month, day] = dateValue.split('-').map(Number);
  const [hour, minute] = timeValue.split(':').map(Number);
  const occurredAt = new Date(year, month - 1, day, hour, minute);
  if (
    !Number.isFinite(occurredAt.getTime()) ||
    occurredAt.getFullYear() !== year ||
    occurredAt.getMonth() !== month - 1 ||
    occurredAt.getDate() !== day ||
    occurredAt.getHours() !== hour ||
    occurredAt.getMinutes() !== minute
  ) return null;
  return occurredAt.toISOString();
};

export function HistoryPage({ repository, now = () => new Date(), downloadBackup }: HistoryPageProps) {
  const [records, setRecords] = useState<WorkoutRecord[] | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [hasActiveDraft, setHasActiveDraft] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(() => {
    // Hash 路由下查询参数位于 hash 内（/#/history?settings=1），兼容两种形态
    const querySource = window.location.hash.includes('?')
      ? window.location.hash.slice(window.location.hash.indexOf('?'))
      : window.location.search;
    return new URLSearchParams(querySource).get('settings') === '1';
  });
  const [error, setError] = useState(false);
  const [backfillOpen, setBackfillOpen] = useState(false);
  const [backfillTemplateId, setBackfillTemplateId] = useState(workoutPlanV6.mainSequence[0].id);
  const [backfillDate, setBackfillDate] = useState(() => localDateValue(now()));
  const [backfillTime, setBackfillTime] = useState('12:00');
  const [backfillNote, setBackfillNote] = useState('');
  const [backfillError, setBackfillError] = useState<string | null>(null);
  const [backfillBusy, setBackfillBusy] = useState(false);
  const [deleteConfirmationId, setDeleteConfirmationId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const mounted = useRef(true);
  const loadSequence = useRef(0);

  const load = useCallback(() => {
    const sequence = ++loadSequence.current;
    if (mounted.current) setError(false);
    return Promise.all([repository.getRecords(), repository.getSettings(), repository.getActiveDraft()])
      .then(([nextRecords, nextSettings, activeDraft]) => {
        if (!mounted.current || sequence !== loadSequence.current) return;
        setRecords([...nextRecords].sort((left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt)));
        setSettings(nextSettings);
        setHasActiveDraft(activeDraft !== null);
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
  const backfillTemplates = [...workoutPlanV6.mainSequence, ...workoutPlanV6.auxiliary];
  const backfillDisabled = backfillBusy || hasActiveDraft || error;
  const resetBackfillForm = () => {
    setBackfillTemplateId(workoutPlanV6.mainSequence[0].id);
    setBackfillDate(localDateValue(now()));
    setBackfillTime('12:00');
    setBackfillNote('');
    setBackfillError(null);
  };
  const submitBackfill = async () => {
    const template = backfillTemplates.find((candidate) => candidate.id === backfillTemplateId);
    const completedAt = occurredAtFromLocalInputs(backfillDate, backfillTime);
    if (!template || !completedAt) {
      setBackfillError('请填写有效的训练日期和时间。');
      return;
    }

    setBackfillBusy(true);
    setBackfillError(null);
    try {
      await repository.createBackfill(
        composeWorkout(template, workoutPlanV6),
        completedAt,
        now().toISOString(),
        backfillNote.trim() || null
      );
      setBackfillOpen(false);
      resetBackfillForm();
      await load();
    } catch {
      if (mounted.current) setBackfillError('补记保存失败，请稍后重试。');
    } finally {
      if (mounted.current) setBackfillBusy(false);
    }
  };
  const deleteBackfill = async (id: string) => {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await repository.deleteBackfill(id);
      setDeleteConfirmationId(null);
      await load();
    } catch {
      if (mounted.current) setDeleteError('删除补记失败，请稍后重试。');
    } finally {
      if (mounted.current) setDeleteBusy(false);
    }
  };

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
      {error && <p className="inline-error" role="alert">历史记录读取失败。</p>}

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

      <section className="surface-card backfill-card" aria-label="补记训练">
        {backfillOpen ? (
          <form
            className="backfill-form"
            onSubmit={(event) => {
              event.preventDefault();
              void submitBackfill();
            }}
          >
            <div>
              <h3>补记训练</h3>
              <p>补记不会影响下一次主训练的轮转。</p>
            </div>
            <label>
              训练计划
              <select value={backfillTemplateId} onChange={(event) => setBackfillTemplateId(event.target.value)} disabled={backfillDisabled}>
                {backfillTemplates.map((template) => <option key={template.id} value={template.id}>{template.title}</option>)}
              </select>
            </label>
            <div className="backfill-date-time">
              <label>
                训练日期
                <input type="date" value={backfillDate} max={localDateValue(now())} onChange={(event) => setBackfillDate(event.target.value)} disabled={backfillDisabled} required />
              </label>
              <label>
                训练时间
                <input type="time" value={backfillTime} onChange={(event) => setBackfillTime(event.target.value)} disabled={backfillDisabled} required />
              </label>
            </div>
            <label>
              备注（可选）
              <textarea value={backfillNote} onChange={(event) => setBackfillNote(event.target.value)} disabled={backfillDisabled} rows={2} />
            </label>
            {backfillError && <p className="inline-error" role="alert">{backfillError}</p>}
            <div className="backfill-actions">
              <button className="secondary-button" type="button" disabled={backfillBusy} onClick={() => { setBackfillOpen(false); resetBackfillForm(); }}>取消</button>
              <button className="primary-button" type="submit" disabled={backfillDisabled}>{backfillBusy ? '正在保存…' : '保存补记'}</button>
            </div>
          </form>
        ) : (
          <>
            <div>
              <h3>补记训练</h3>
              {hasActiveDraft && <p className="inline-error">请先继续或完成当前训练</p>}
            </div>
            <button className="secondary-button" type="button" disabled={hasActiveDraft || error} onClick={() => { setBackfillError(null); setBackfillOpen(true); }}>补记训练</button>
          </>
        )}
      </section>

      <section aria-label="训练记录">
        <h3 className="list-title">全部记录</h3>
        {records.length === 0 ? <p className="empty-state">还没有训练记录。</p> : (
          <ol className="history-list">
            {records.map((record) => (
              <li key={record.id} className="surface-card history-item">
                <div className="history-item-details">
                  <strong>{record.snapshot.title}</strong>
                  <time dateTime={record.completedAt}>{new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(record.completedAt))}</time>
                  {record.entryMethod === 'backfill' && <span className="backfill-badge">补记</span>}
                </div>
                <div className="history-item-actions">
                  <span className={record.status === 'undone' ? 'status-undone' : 'status-completed'}>
                    {record.status === 'undone' ? '已撤销' : '已完成'}
                  </span>
                  {record.entryMethod === 'backfill' && (deleteConfirmationId === record.id ? (
                    <div className="backfill-delete-confirmation">
                      <p>确认删除这条补记？</p>
                      {deleteError && <p className="inline-error" role="alert">{deleteError}</p>}
                      <div>
                        <button className="text-button" type="button" disabled={deleteBusy} onClick={() => { setDeleteConfirmationId(null); setDeleteError(null); }}>取消</button>
                        <button className="secondary-button" type="button" disabled={deleteBusy || error} onClick={() => void deleteBackfill(record.id)}>{deleteBusy ? '正在删除…' : '确认删除'}</button>
                      </div>
                    </div>
                  ) : (
                    <button className="text-button" type="button" disabled={deleteBusy || error} onClick={() => { setDeleteError(null); setDeleteConfirmationId(record.id); }}>删除补记</button>
                  ))}
                </div>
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
