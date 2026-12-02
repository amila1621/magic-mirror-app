import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { Badge } from './ui.jsx';

const NAV = [
  { to: '/', label: 'Overview', min: 'viewer', end: true },
  { to: '/analytics', label: 'Analytics', min: 'viewer' },
  { to: '/products', label: 'Catalog', min: 'viewer' },
  { to: '/settings', label: 'Brand settings', min: 'viewer' },
  { to: '/keys', label: 'API keys', min: 'admin' },
  { to: '/staff', label: 'Staff', min: 'owner' },
];

export function Mark({ className = '' }) {
  return (
    <svg className={`mark ${className}`} viewBox="0 0 32 32" aria-hidden="true">
      <ellipse cx="16" cy="16" rx="7.5" ry="10.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12.5 11.5c1-1.4 2.2-2 3.5-2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export default function Layout() {
  const { me, brand, can, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="shell">
      <aside className={`rail${open ? ' rail-open' : ''}`}>
        <div className="rail-top">
          <div className="rail-mark">
            <Mark />
            <span>Magic Mirror</span>
          </div>
          <button
            type="button"
            className="rail-toggle"
            aria-expanded={open}
            aria-controls="rail-nav"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Close' : 'Menu'}
          </button>
        </div>

        <p className="rail-brand" title={brand?.name}>
          {brand?.name}
        </p>
        <p className="rail-meta">
          <Badge tone={brand?.status === 'active' ? 'ok' : 'warn'}>{brand?.status}</Badge>
          <span>{brand?.plan} plan</span>
        </p>

        <nav id="rail-nav" className="rail-nav" aria-label="Portal">
          {NAV.filter((item) => can(item.min)).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) => `rail-link${isActive ? ' is-active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="rail-foot">
          <NavLink to="/account" className="rail-user" onClick={() => setOpen(false)}>
            <span className="rail-user-name">{me?.user.name || me?.user.email}</span>
            <span className="rail-user-role">{me?.user.role}</span>
          </NavLink>
          <button type="button" className="btn btn-ghost rail-signout" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="main" key={location.pathname}>
        <Outlet />
      </main>
    </div>
  );
}
