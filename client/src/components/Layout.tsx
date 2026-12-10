import { NavLink, Outlet } from "react-router-dom";

function IconChart() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3v18h18" /><path d="M7 14l4-4 3 3 5-6" />
    </svg>
  );
}
function IconUsers() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export default function Layout() {
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 16 L9 9 L13 13 L20 4" />
            </svg>
          </div>
          <div>
            <div className="brand-name">ChurnPulse</div>
            <div className="brand-sub">Churn intelligence</div>
          </div>
        </div>

        <div className="nav-label">Analyze</div>
        <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
          <IconChart /> Dashboard
        </NavLink>
        <NavLink to="/customers" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
          <IconUsers /> Customers
        </NavLink>

        <div className="sidebar-footer">
          <strong>Production workspace</strong>
          Metrics computed live from your database records.
        </div>
      </aside>

      <div className="main">
        <Outlet />
      </div>
    </div>
  );
}