import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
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
  const [isCollapsed, setIsCollapsed] = React.useState(false);
  const [isMobileOpen, setIsMobileOpen] = React.useState(false);
  if (!user) return <Navigate to="/login" replace />;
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

export default function App(): JSX.Element {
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
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
