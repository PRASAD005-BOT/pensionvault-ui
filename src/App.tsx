import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AuthProvider, ThemeProvider, useAuth } from './context';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import Login from './pages/Login';
import Landing from './pages/Landing';
import Dashboard from './pages/Dashboard';
import Members from './pages/Members';
import Employers from './pages/Employers';
import Claims from './pages/Claims';
import Remittances from './pages/Remittances';
import Ledger from './pages/Ledger';
import Schemes from './pages/Schemes';
import Investments from './pages/Investments';
import Annuity from './pages/Annuity';
import Reports from './pages/Reports';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import Users from './pages/Users';
import './index.css';

function Layout(): JSX.Element {
  const { user } = useAuth();
  const location = useLocation();
  const [isCollapsed, setIsCollapsed] = React.useState(false);
  const [isMobileOpen, setIsMobileOpen] = React.useState(false);
  if (!user) return <Navigate to="/login" replace />;

  if (user.role === 'Member') {
    const isPendingOrRejected = !user.employeeId || user.employeeId.startsWith('PENDING') || user.employeeId.startsWith('REJECTED');
    if (isPendingOrRejected && !['/dashboard', '/notifications', '/profile'].includes(location.pathname)) {
      return <Navigate to="/dashboard" replace />;
    }
  }

  return (
    <div className={`app-shell ${isCollapsed ? 'collapsed' : ''}`}>
      <Sidebar
        isCollapsed={isCollapsed}
        setIsCollapsed={setIsCollapsed}
        isMobileOpen={isMobileOpen}
        setIsMobileOpen={setIsMobileOpen}
      />
      <div className="main-content">
        <Topbar
          isCollapsed={isCollapsed}
          setIsCollapsed={setIsCollapsed}
          isMobileOpen={isMobileOpen}
          setIsMobileOpen={setIsMobileOpen}
        />
        <Outlet />
      </div>
    </div>
  );
}

function LoginRoute(): JSX.Element {
  const { user } = useAuth();
  if (user) return <Navigate to="/dashboard" replace />;
  return <Login />;
}

interface ToastItem {
  id: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
  leaving?: boolean;
}

const TOAST_ICONS: Record<string, string> = {
  success: '✓',
  error: '✕',
  warning: '!',
  info: 'i',
};

const TOAST_LABELS: Record<string, string> = {
  success: 'Success',
  error: 'Error',
  warning: 'Warning',
  info: 'Info',
};

export default function App(): JSX.Element {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);

  const dismiss = React.useCallback((id: string) => {
    setToasts(prev => prev.map(t => t.id === id ? { ...t, leaving: true } : t));
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 290);
  }, []);

  React.useEffect(() => {
    (window as any).showToast = (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') => {
      const id = Math.random().toString(36).substring(2, 9);
      setToasts(prev => [...prev, { id, message, type }]);
      setTimeout(() => dismiss(id), 4000);
    };
  }, [dismiss]);

  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <Routes>
            {/* ── PUBLIC ROUTES ── */}
            <Route path="/"      element={<Landing />} />
            <Route path="/login" element={<LoginRoute />} />

            {/* ── PROTECTED APP ROUTES ── */}
            <Route element={<Layout />}>
              <Route path="/dashboard"    element={<Dashboard />} />
              <Route path="/members"      element={<Members />} />
              <Route path="/employers"    element={<Employers />} />
              <Route path="/claims"       element={<Claims />} />
              <Route path="/remittances"  element={<Remittances />} />
              <Route path="/ledger"       element={<Ledger />} />
              <Route path="/schemes"      element={<Schemes />} />
              <Route path="/investments"  element={<Investments />} />
              <Route path="/annuity"      element={<Annuity />} />
              <Route path="/reports"      element={<Reports />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/profile"      element={<Profile />} />
              <Route path="/users"        element={<Users />} />
              <Route path="*"            element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Routes>

          {/* ── Toast Notification Portal ── */}
          <div style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            pointerEvents: 'none',
            alignItems: 'flex-end',
          }}>
            {toasts.map(t => (
              <div key={t.id} className={`pv-toast ${t.type}${t.leaving ? ' leaving' : ''}`}>
                {/* Coloured icon tile */}
                <div className="pv-toast-icon">
                  <strong style={{ fontFamily: 'monospace', fontSize: 14 }}>{TOAST_ICONS[t.type]}</strong>
                </div>

                {/* Label + message */}
                <div className="pv-toast-body">
                  <span className="pv-toast-label">{TOAST_LABELS[t.type]}</span>
                  <span className="pv-toast-message">{t.message}</span>
                </div>

                {/* Dismiss button */}
                <button className="pv-toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss">
                  ✕
                </button>

                {/* Auto-drain progress bar */}
                <div className="pv-toast-progress" />
              </div>
            ))}
          </div>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

