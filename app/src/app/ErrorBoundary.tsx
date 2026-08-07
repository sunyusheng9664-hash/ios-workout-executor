import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('APP_RENDER_FAILED', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <main className="fatal-error">
        <p className="eyebrow">本地数据没有被清除</p>
        <h1>页面暂时无法打开</h1>
        <p>你可以安全重新加载，或先进入历史页导出备份。</p>
        <div className="button-stack">
          <button className="primary-button" type="button" onClick={() => window.location.reload()}>
            重新加载
          </button>
          <a className="secondary-button" href="/history?settings=1">打开备份设置</a>
        </div>
      </main>
    );
  }
}
