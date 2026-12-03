import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Logo } from '../components/Layout.jsx';
import { useAdminAuth } from './adminAuth.jsx';

const NAV = [
  { to: '/admin', label: 'Shops', end: true },
  { to: '/admin/admins', label: 'Admins' },
];

export default function AdminLayout() {
  const { me, logout } = useAdminAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="shell shell-admin">
      <aside className={`rail rail-admin${open ? ' rail-open' : ''}`}>
        <div className="rail-top">
          <div className="rail-mark">
            <Logo />
            <span>Magic Mirror</span>
          </div>
          <button type="button" className="rail-toggle" aria-expanded={open} aria-controls="admin-nav" onClick={() => setOpen((v) => !v)}>
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
        <p className="rail-brand">Platform</p>
        <p className="rail-meta">
          <span className="badge badge-warn">admin</span>
          <span>every shop</span>
        </p>
        <nav id="admin-nav" className="rail-nav" aria-label="Admin">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `rail-link${isActive || (item.end && location.pathname.startsWith('/admin/shops/')) ? ' is-active' : ''}`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="rail-foot">
          <span className="rail-user">
            <span className="rail-user-name">{me?.name || me?.email}</span>
            <span className="rail-user-role">platform admin</span>
          </span>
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
