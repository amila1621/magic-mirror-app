import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import AdminLayout from './admin/AdminLayout.jsx';
import { AdminLogin, AdminSetup } from './admin/AdminAuthPages.jsx';
import Admins from './admin/Admins.jsx';
import { AdminAuthProvider, useAdminAuth } from './admin/adminAuth.jsx';
import Shop from './admin/Shop.jsx';
import Shops from './admin/Shops.jsx';
import Layout from './components/Layout.jsx';
import { Button, Loading } from './components/ui.jsx';
import { useAuth } from './lib/auth.jsx';
import { t } from './lib/i18n.jsx';
import Account from './pages/Account.jsx';
import Analytics from './pages/Analytics.jsx';
import { AcceptInvite, ForgotPassword, Login, ResetPassword } from './pages/Auth.jsx';
import Keys from './pages/Keys.jsx';
import Overview from './pages/Overview.jsx';
import Products from './pages/Products.jsx';
import Settings from './pages/Settings.jsx';
import FitNotes from './pages/FitNotes.jsx';
import SizeCharts from './pages/SizeCharts.jsx';
import Staff from './pages/Staff.jsx';

function RequireAuth({ children }) {
  const { status, resume, logout } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Loading label={t('app.opening')} />;
  if (status === 'unreachable') {
    return (
      <div className="unreachable" role="alert">
        <h1>{t('app.unreachable')}</h1>
        <p>{t('app.unreachableNote')}</p>
        <div className="confirm">
          <Button type="button" onClick={resume}>
            {t('ui.tryAgain')}
          </Button>
          <Button type="button" variant="ghost" onClick={logout}>
            {t('ui.signOut')}
          </Button>
        </div>
      </div>
    );
  }
  if (status !== 'signedIn') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function RequireAdmin({ children }) {
  const { status, resume, logout } = useAdminAuth();
  const location = useLocation();
  if (status === 'loading') return <Loading label="Opening the admin area" />;
  if (status === 'unreachable') {
    return (
      <div className="unreachable" role="alert">
        <h1>We can't reach the admin service right now.</h1>
        <p>The service may be restarting. You are still signed in.</p>
        <div className="confirm">
          <Button type="button" onClick={resume}>
            Try again
          </Button>
          <Button type="button" variant="ghost" onClick={logout}>
            Sign out
          </Button>
        </div>
      </div>
    );
  }
  if (status !== 'signedIn') return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  return children;
}

function RequireRole({ min, children }) {
  const { can } = useAuth();
  return can(min) ? children : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/accept-invite" element={<AcceptInvite />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Overview />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="products" element={<Products />} />
        <Route path="size-charts" element={<SizeCharts />} />
        <Route path="fit-notes" element={<FitNotes />} />
        <Route path="settings" element={<Settings />} />
        <Route
          path="keys"
          element={
            <RequireRole min="admin">
              <Keys />
            </RequireRole>
          }
        />
        <Route
          path="staff"
          element={
            <RequireRole min="owner">
              <Staff />
            </RequireRole>
          }
        />
        <Route path="account" element={<Account />} />
      </Route>
      {/* Platform admin area: its own sign-in, never shared with brand sessions */}
      <Route
        path="/admin"
        element={
          <AdminAuthProvider>
            <Outlet />
          </AdminAuthProvider>
        }
      >
        <Route path="login" element={<AdminLogin />} />
        <Route path="setup" element={<AdminSetup />} />
        <Route
          element={
            <RequireAdmin>
              <AdminLayout />
            </RequireAdmin>
          }
        >
          <Route index element={<Shops />} />
          <Route path="shops/:slug" element={<Shop />} />
          <Route path="admins" element={<Admins />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
