import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import PublicLayout from '@/shared/layouts/PublicLayout';
import DashboardLayout from '@/shared/layouts/DashboardLayout';
import ProtectedRoute from './ProtectedRoute';

const Landing = lazy(() => import('@/features/home/pages/Landing'));
const RouteFinder = lazy(() => import('@/features/routes/pages/RouteFinder'));
const RouteDetail = lazy(() => import('@/features/routes/pages/RouteDetail'));
const Terminals = lazy(() => import('@/features/terminals/pages/Terminals'));
const TerminalDetail = lazy(() => import('@/features/terminals/pages/TerminalDetail'));
const TransportCategory = lazy(() => import('@/features/transport/pages/TransportCategory'));
const FareGuide = lazy(() => import('@/features/fares/pages/FareGuide'));
const Advisories = lazy(() => import('@/features/advisories/pages/Advisories'));
const InfoPage = lazy(() => import('@/features/home/pages/InfoPage'));
const NotFound = lazy(() => import('@/features/home/pages/NotFound'));

const Login = lazy(() => import('@/features/auth/pages/Login'));
const RegisterCommuter = lazy(() => import('@/features/auth/pages/RegisterCommuter'));
const RegisterDriver = lazy(() => import('@/features/auth/pages/RegisterDriver'));
const ForgotPassword = lazy(() => import('@/features/auth/pages/ForgotPassword').then((module) => ({ default: module.ForgotPassword })));
const ResetPassword = lazy(() => import('@/features/auth/pages/ResetPassword').then((module) => ({ default: module.ResetPassword })));
const VerifyEmail = lazy(() => import('@/features/auth/pages/VerifyEmail').then((module) => ({ default: module.VerifyEmail })));

const Notifications = lazy(() => import('@/features/notifications/pages/Notifications'));
const AccountSecurity = lazy(() => import('@/features/account/pages/AccountSecurity'));

const CommuterDashboard = lazy(() => import('@/features/dashboard/pages/CommuterDashboard'));
const CommuterProfile = lazy(() => import('@/features/account/pages/CommuterProfile'));
const MyReports = lazy(() => import('@/features/complaints/pages/MyReports'));
const ReportNew = lazy(() => import('@/features/complaints/pages/ReportNew'));
const ReportDetail = lazy(() => import('@/features/complaints/pages/ReportDetail'));

const DriverPending = lazy(() => import('@/features/auth/pages/DriverPending'));
const DriverDashboard = lazy(() => import('@/features/dashboard/pages/DriverDashboard'));
const DriverVehicles = lazy(() => import('@/features/vehicles/pages/DriverVehicles'));
const DriverAssignments = lazy(() => import('@/features/assignments/pages/DriverAssignments'));
const DriverUpdateRequests = lazy(() => import('@/features/update-requests/pages/DriverUpdateRequests'));
const DriverProfile = lazy(() => import('@/features/account/pages/DriverProfile'));

const AdminDashboard = lazy(() => import('@/features/dashboard/pages/AdminDashboard'));
const AdminTerminals = lazy(() => import('@/features/terminals/pages/AdminTerminals'));
const AdminRoutes = lazy(() => import('@/features/routes/pages/AdminRoutes'));
const AdminFares = lazy(() => import('@/features/fares/pages/AdminFares'));
const AdminVehicles = lazy(() => import('@/features/vehicles/pages/AdminVehicles'));
const AdminAssignments = lazy(() => import('@/features/assignments/pages/AdminAssignments'));
const AdminDrivers = lazy(() => import('@/features/drivers/pages/AdminDrivers'));
const AdminUsers = lazy(() => import('@/features/users/pages/AdminUsers'));
const AdminUpdateRequests = lazy(() => import('@/features/update-requests/pages/AdminUpdateRequests'));
const AdminReports = lazy(() => import('@/features/complaints/pages/AdminReports'));
const AdminReportDetail = lazy(() => import('@/features/complaints/pages/AdminReportDetail'));
const AdminObstructions = lazy(() => import('@/features/advisories/pages/AdminObstructions'));
const AdminAnalytics = lazy(() => import('@/features/analytics/pages/AdminAnalytics'));
const AdminAuditLogs = lazy(() => import('@/features/audit/pages/AdminAuditLogs'));
const AdminTransportationTypes = lazy(() => import('@/features/transport/pages/AdminTransportationTypes'));
const AdminAvailability = lazy(() => import('@/features/vehicles/pages/AdminAvailability'));
const AdminResearch = lazy(() => import('@/features/terminals/pages/AdminResearch'));

export default function App() {
  return (
    <Routes>
      {/* Public — no login required */}
      <Route element={<PublicLayout />}>
        <Route index element={<Landing />} />
        <Route path="routes" element={<RouteFinder />} />
        <Route path="routes/:id" element={<RouteDetail />} />
        <Route path="terminals" element={<Terminals />} />
        <Route path="terminals/:id" element={<TerminalDetail />} />
        <Route path="transport/:type" element={<TransportCategory />} />
        <Route path="fares" element={<FareGuide />} />
        <Route path="advisories" element={<Advisories />} />
        <Route path="about" element={<InfoPage page="about" />} />
        <Route path="contact" element={<InfoPage page="contact" />} />
        <Route path="privacy" element={<InfoPage page="privacy" />} />
        <Route path="terms" element={<InfoPage page="terms" />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<RegisterCommuter />} />
        <Route path="register/driver" element={<RegisterDriver />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route element={<ProtectedRoute roles={['driver']} />}>
          <Route path="driver/pending" element={<DriverPending />} />
        </Route>
      </Route>

      {/* Authenticated dashboards */}
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="notifications" element={<Notifications />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['commuter']} />}>
        <Route element={<DashboardLayout />}>
          <Route path="commuter/dashboard" element={<CommuterDashboard />} />
          <Route path="commuter/profile" element={<CommuterProfile />} />
          <Route path="commuter/reports" element={<MyReports />} />
          <Route path="commuter/reports/new" element={<ReportNew />} />
          <Route path="commuter/reports/:id" element={<ReportDetail />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['driver']} requireApproved />}>
        <Route element={<DashboardLayout />}>
          <Route path="driver/dashboard" element={<DriverDashboard />} />
          <Route path="driver/vehicles" element={<DriverVehicles />} />
          <Route path="driver/assignments" element={<DriverAssignments />} />
          <Route path="driver/update-requests" element={<DriverUpdateRequests />} />
          <Route path="driver/profile" element={<DriverProfile />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['admin']} />}>
        <Route element={<DashboardLayout />}>
          <Route path="admin/dashboard" element={<AdminDashboard />} />
          <Route path="admin/terminals" element={<AdminTerminals />} />
          <Route path="admin/routes" element={<AdminRoutes />} />
          <Route path="admin/fares" element={<AdminFares />} />
          <Route path="admin/transportation-types" element={<AdminTransportationTypes />} />
          <Route path="admin/availability" element={<AdminAvailability />} />
          <Route path="admin/research" element={<AdminResearch />} />
          <Route path="admin/vehicles" element={<AdminVehicles />} />
          <Route path="admin/assignments" element={<AdminAssignments />} />
          <Route path="admin/drivers" element={<AdminDrivers />} />
          <Route path="admin/users" element={<AdminUsers />} />
          <Route path="admin/update-requests" element={<AdminUpdateRequests />} />
          <Route path="admin/reports" element={<AdminReports />} />
          <Route path="admin/reports/:id" element={<AdminReportDetail />} />
          <Route path="admin/obstructions" element={<AdminObstructions />} />
          <Route path="admin/analytics" element={<AdminAnalytics />} />
          <Route path="admin/audit-logs" element={<AdminAuditLogs />} />
          <Route path="admin/profile" element={<AccountSecurity />} />
        </Route>
      </Route>

      <Route element={<PublicLayout />}>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
