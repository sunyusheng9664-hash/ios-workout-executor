import { NavLink, Outlet } from 'react-router-dom';

const tabs = [
  { to: '/', label: '今日', end: true },
  { to: '/plan', label: '计划', end: false },
  { to: '/history', label: '历史', end: false }
];

export function AppShell() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">私人训练工具</p>
          <h1>训练执行器</h1>
        </div>
      </header>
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
