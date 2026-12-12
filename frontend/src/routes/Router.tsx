import { Route, Routes, useLocation } from "react-router-dom";
import Navbar from "../components/layout/Navbar";
import Sidebar from "../components/layout/Sidebar";
import Dashboard from "../pages/Dashboard";
import PropertiesPage from "../pages/PropertiesPage";
import LoginPage from "../features/auth/LoginPage";
import RegisterPage from "../features/auth/RegisterPage";
import AcceptInvitationPage from "../features/auth/AcceptInvitationPage";
import ForgotPasswordPage from "../features/auth/ForgotPasswordPage";
import ResetPasswordPage from "../features/auth/ResetPasswordPage";
import ProtectedRoute from "../features/auth/ProtectedRoute";

import TenantsPage from "../pages/TenantsPage";
import UnitsPage from "../pages/UnitsPage";
import LeasesPage from "../pages/LeasesPage";
import PaymentsPage from "../pages/PaymentsPage";
import MaintenancePage from "../pages/MaintenancePage";
import AdminAuditPage from "../pages/AdminAuditPage";
import TenantPortalPage from "../pages/TenantPortalPage";
import InvitationsPage from "../pages/InvitationsPage";
import DocumentsPage from "../pages/DocumentsPage";
import { useAppSelector } from "../app/hooks";
import type { Role } from "../types/auth";

const staffRoles: Role[] = ["Admin", "Manager", "Staff"];

function HomePage() {
  const role = useAppSelector((s) => s.auth.user?.role);
  return role === "Tenant" ? <TenantPortalPage /> : <Dashboard />;
}

export default function Router() {
  const authenticated = Boolean(useAppSelector((s) => s.auth.token));
  const location = useLocation();

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar />
      <div
        className={`mx-auto grid max-w-6xl grid-cols-1 ${authenticated ? "md:grid-cols-[16rem_1fr]" : ""}`}
      >
        {authenticated ? <Sidebar /> : null}
        <main>
          <div key={location.pathname} className="animate-fade-in">
            <Routes>
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <HomePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/tenant"
                element={
                  <ProtectedRoute roles={["Tenant"]}>
                    <TenantPortalPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/properties"
                element={
                  <ProtectedRoute roles={staffRoles}>
                    <PropertiesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/tenants"
                element={
                  <ProtectedRoute roles={staffRoles}>
                    <TenantsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/units"
                element={
                  <ProtectedRoute roles={staffRoles}>
                    <UnitsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/leases"
                element={
                  <ProtectedRoute roles={staffRoles}>
                    <LeasesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/payments"
                element={
                  <ProtectedRoute roles={staffRoles}>
                    <PaymentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/maintenance"
                element={
                  <ProtectedRoute roles={staffRoles}>
                    <MaintenancePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/invitations"
                element={
                  <ProtectedRoute roles={["Admin", "Manager"]}>
                    <InvitationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents"
                element={
                  <ProtectedRoute roles={staffRoles}>
                    <DocumentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/audit"
                element={
                  <ProtectedRoute roles={["Admin"]}>
                    <AdminAuditPage />
                  </ProtectedRoute>
                }
              />

              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
            </Routes>
          </div>
        </main>
      </div>
    </div>
  );
}
