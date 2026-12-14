import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import NavIcon, { type NavIconName } from './NavIcon';

const navLinkClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'nav-link active' : 'nav-link');

interface NavItem {
  to: string;
  label: string;
  icon: NavIconName;
  signedInOnly?: boolean;
}

const NAV_GROUPS: { title?: string; items: NavItem[] }[] = [
  { items: [{ to: '/dashboard', label: 'Dashboard', icon: 'dashboard', signedInOnly: true }] },
  {
    title: 'Inventory',
    items: [
      { to: '/products', label: 'Products', icon: 'products' },
      { to: '/stock-movements', label: 'Stock Movements', icon: 'movements', signedInOnly: true },
    ],
  },
  { title: 'Sales', items: [{ to: '/orders', label: 'Sales Orders', icon: 'orders', signedInOnly: true }] },
  {
    title: 'Purchasing',
    items: [
      { to: '/purchase-orders', label: 'Purchase Orders', icon: 'purchases', signedInOnly: true },
      { to: '/suppliers', label: 'Suppliers', icon: 'suppliers', signedInOnly: true },
    ],
  },
  {
    items: [
      { to: '/settings', label: 'Settings', icon: 'settings', signedInOnly: true },
      { to: '/about', label: 'About', icon: 'about' },
    ],
  },
];

function NavLinks({ isAuthenticated, onNavigate }: { isAuthenticated: boolean; onNavigate?: () => void }) {
  return (
    <>
      {NAV_GROUPS.map((group) => {
        const items = group.items.filter((item) => isAuthenticated || !item.signedInOnly);
        if (items.length === 0) return null;
        return (
          <div key={items[0].to} className="nav-group">
            {group.title && <p className="nav-group-title">{group.title}</p>}
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} className={navLinkClass} onClick={onNavigate}>
                <NavIcon name={item.icon} />
                {item.label}
              </NavLink>
            ))}
          </div>
        );
      })}
    </>
  );
}

export default function Layout() {
  const { user, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            className="hamburger-btn"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={sidebarOpen}
          >
            ☰
          </button>
          <div className="brand">📦 Inventory &amp; Order System</div>
        </div>
        <div className="user-info">
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          {isAuthenticated ? (
            <>
              <span className="user-badge">{user?.displayName || user?.username} · {user?.role}</span>
              <button className="btn small" onClick={handleLogout}>Log out</button>
            </>
          ) : (
            <>
              <span className="user-badge">Guest (view only)</span>
              <Link className="btn small primary" to="/login">Sign in</Link>
            </>
          )}
        </div>
      </header>

      {sidebarOpen && (
        <div className="mobile-sidebar-overlay" onClick={() => setSidebarOpen(false)}>
          <div className="mobile-sidebar-panel" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-sidebar-header">
              <div className="brand">📦 Menu</div>
              <button className="mobile-sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu">×</button>
            </div>
            <nav>
              <NavLinks isAuthenticated={isAuthenticated} onNavigate={() => setSidebarOpen(false)} />
            </nav>
          </div>
        </div>
      )}

      <div className="app-body">
        <aside className="sidebar">
          <nav aria-label="Main">
            <NavLinks isAuthenticated={isAuthenticated} />
          </nav>
        </aside>
        <div className="app-main">
          <main className="app-content">
            <Outlet />
          </main>
          <footer className="app-footer">
            Portfolio project — React + TypeScript + .NET Web API + EF Core
          </footer>
        </div>
      </div>
    </div>
  );
}
