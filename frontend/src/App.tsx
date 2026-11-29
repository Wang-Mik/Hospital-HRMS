import React, { Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { MainLayout } from './components/layout/MainLayout';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { PageLoadingFallback } from './components/common/PageLoadingFallback';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ROLE_GROUPS } from './constants/roles';

// Lazy-loaded route components for optimal Lighthouse Performance & TBT reduction
const Dashboard = React.lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Login = React.lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })));
const PersonalInformation = React.lazy(() => import('./pages/PersonalInformation').then((m) => ({ default: m.PersonalInformation })));
const SystemManagement = React.lazy(() => import('./pages/SystemManagement').then((m) => ({ default: m.SystemManagement })));
const HRManagement = React.lazy(() => import('./pages/HRManagement').then((m) => ({ default: m.HRManagement })));
const TimeOffLeaves = React.lazy(() => import('./pages/TimeOffLeaves').then((m) => ({ default: m.TimeOffLeaves })));
const ShiftRostering = React.lazy(() => import('./pages/ShiftRostering').then((m) => ({ default: m.ShiftRostering })));
const ShiftHandovers = React.lazy(() => import('./pages/ShiftHandovers').then((m) => ({ default: m.ShiftHandovers })));
const DailyBriefings = React.lazy(() => import('./pages/DailyBriefings').then((m) => ({ default: m.DailyBriefings })));
const DailyTasks = React.lazy(() => import('./pages/DailyTasks').then((m) => ({ default: m.DailyTasks })));
const AttendanceClock = React.lazy(() => import('./pages/AttendanceClock').then((m) => ({ default: m.AttendanceClock })));
const StaffDirectory = React.lazy(() => import('./pages/StaffDirectory').then((m) => ({ default: m.StaffDirectory })));
const PayrollManagement = React.lazy(() => import('./pages/PayrollManagement').then((m) => ({ default: m.PayrollManagement })));
const Notifications = React.lazy(() => import('./pages/Notifications').then((m) => ({ default: m.Notifications })));
const Settings = React.lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));

const PwaLaunchRedirect: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('source') !== 'pwa') return;
    if (sessionStorage.getItem('hrms_pwa_launch_handled')) return;

    sessionStorage.setItem('hrms_pwa_launch_handled', '1');
    try {
      const saved = localStorage.getItem('hrms_user_preferences');
      if (!saved) return;
      const prefs = JSON.parse(saved);
      const allowedRoutes = ['/', '/shifts', '/tasks', '/profile'];
      if (
        prefs?.desktopOpenDefaultRoute !== false &&
        typeof prefs?.defaultPage === 'string' &&
        prefs.defaultPage !== '/' &&
        allowedRoutes.includes(prefs.defaultPage)
      ) {
        navigate(prefs.defaultPage, { replace: true });
      }
    } catch {
      // ignore invalid preference JSON
    }
  }, [location.search, navigate]);

  return null;
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <PwaLaunchRedirect />
        <Suspense fallback={<PageLoadingFallback />}>
        <Routes>
          {/* Public Route */}
          <Route path="/login" element={<Login />} />

          {/* Protected Internal Routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<MainLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="profile" element={<PersonalInformation />} />
              <Route path="shifts" element={<ShiftRostering />} />
              <Route path="attendance" element={<AttendanceClock />} />
              <Route path="handovers" element={<ShiftHandovers />} />
              <Route path="briefings" element={<DailyBriefings />} />
              <Route path="tasks" element={<DailyTasks />} />
              <Route path="leave" element={<TimeOffLeaves />} />
              <Route path="employees" element={<StaffDirectory defaultTab="staff" />} />
              <Route path="licenses" element={<StaffDirectory defaultTab="licenses" />} />
              <Route path="payroll" element={<PayrollManagement />} />
              <Route path="settings" element={<Settings />} />

              {/* Role-Restricted Clinical Administration & System Management */}
              <Route element={<ProtectedRoute allowedRoles={['SUPER_ADMIN']} />}>
                <Route path="admin" element={<SystemManagement />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={[...ROLE_GROUPS.HR_OPERATIONS]} />}>
                <Route path="hr" element={<HRManagement />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  </ErrorBoundary>
  );
};

export default App;
