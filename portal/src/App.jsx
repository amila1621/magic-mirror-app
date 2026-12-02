import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import { useAuth } from './lib/auth.jsx';
import Account from './pages/Account.jsx';
import Analytics from './pages/Analytics.jsx';
import { AcceptInvite, ForgotPassword, Login, ResetPassword } from './pages/Auth.jsx';
import Keys from './pages/Keys.jsx';
import Overview from './pages/Overview.jsx';
import Products from './pages/Products.jsx';
import Settings from './pages/Settings.jsx';
import Staff from './pages/Staff.jsx';

function RequireAuth({ children }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Loading label="Opening your portal" />;
  if (status !== 'signedIn') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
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
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
