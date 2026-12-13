import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import logoUrl from '../assets/logo.png';
import { Badge } from './ui.jsx';

const NAV = [
  { to: '/', label: 'Overview', min: 'viewer', end: true },
  { to: '/analytics', label: 'Analytics', min: 'viewer' },
  { to: '/products', label: 'Catalog', min: 'viewer' },
  { to: '/size-charts', label: 'Size charts', min: 'viewer' },
  { to: '/fit-notes', label: 'Fit notes', min: 'viewer' },
  { to: '/settings', label: 'Brand settings', min: 'viewer' },
  { to: '/keys', label: 'API keys', min: 'admin' },
  { to: '/staff', label: 'Staff', min: 'owner' },
];

export function Logo({ className = '' }) {
  return <img className={`logo ${className}`} src={logoUrl} alt="" width="30" height="30" />;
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
            <Logo />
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
