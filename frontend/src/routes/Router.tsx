import { lazy, Suspense, type ReactNode } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import Navbar from "../components/layout/Navbar";
import Sidebar from "../components/layout/Sidebar";
import AppBreadcrumbs from "../components/layout/AppBreadcrumbs";
import ProtectedRoute from "../features/auth/ProtectedRoute";
import { useAppSelector } from "../app/hooks";
import { useSidebarCollapsed } from "../hooks/useSidebarCollapsed";
import { useCurrency } from "../lib/currency";
import type { Role } from "../types/auth";

// Page components are lazy-loaded so the initial bundle only carries the
// shell (router, store, layout); each route downloads its page chunk on
// first navigation. Auth pages stay lazy too — most visits land on "/" or
// "/login" and never need the rest.
const Dashboard = lazy(() => import("../pages/Dashboard"));
const OverviewPage = lazy(() => import("../pages/OverviewPage"));
const PropertiesPage = lazy(() => import("../pages/PropertiesPage"));
const PropertyDetailPage = lazy(() => import("../pages/PropertyDetailPage"));
const LoginPage = lazy(() => import("../features/auth/LoginPage"));
const RegisterPage = lazy(() => import("../features/auth/RegisterPage"));
const AcceptInvitationPage = lazy(() => import("../features/auth/AcceptInvitationPage"));
const ForgotPasswordPage = lazy(() => import("../features/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("../features/auth/ResetPasswordPage"));

const TenantsPage = lazy(() => import("../pages/TenantsPage"));
const TenantDetailPage = lazy(() => import("../pages/TenantDetailPage"));
const UnitsPage = lazy(() => import("../pages/UnitsPage"));
const LeasesPage = lazy(() => import("../pages/LeasesPage"));
const LeaseDetailPage = lazy(() => import("../pages/LeaseDetailPage"));
const PaymentsPage = lazy(() => import("../pages/PaymentsPage"));
const MaintenancePage = lazy(() => import("../pages/MaintenancePage"));
const AdminAuditPage = lazy(() => import("../pages/AdminAuditPage"));
const TenantPortalPage = lazy(() => import("../pages/TenantPortalPage"));
const InvitationsPage = lazy(() => import("../pages/InvitationsPage"));
const DocumentsPage = lazy(() => import("../pages/DocumentsPage"));
const NotFoundPage = lazy(() => import("../pages/NotFoundPage"));

const staffRoles: Role[] = ["Admin", "Manager", "Staff"];

function HomePage() {
  const role = useAppSelector((s) => s.auth.user?.role);
  return role === "Tenant" ? <TenantPortalPage /> : <Dashboard />;
}

function CurrencyScope({ children }: { children: ReactNode }) {
  // Subscribing here re-renders only the routed page content when the display
  // currency changes, so Navbar and Sidebar never re-render.
  useCurrency();
  return <>{children}</>;
}

export default function Router() {
  const authenticated = useAppSelector((s) => Boolean(s.auth.token && s.auth.user));
  const { collapsed } = useSidebarCollapsed();
  const location = useLocation();

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar />
      <div
        className={`grid grid-cols-1 ${
          authenticated
            ? collapsed
              ? "w-full md:grid-cols-[4.25rem_1fr]"
              : "w-full md:grid-cols-[16rem_1fr]"
            : "w-full"
        }`}
      >
        {authenticated ? <Sidebar /> : null}
        <main className="min-w-0">
          {authenticated ? <AppBreadcrumbs /> : null}
          <div key={location.pathname} className="animate-fade-in">
            <Suspense fallback={<p className="state-loading">Loading.</p>}>
              <CurrencyScope>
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
                    path="/properties/:id"
                    element={
                      <ProtectedRoute roles={staffRoles}>
                        <PropertyDetailPage />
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
                    path="/tenants/:id"
                    element={
                      <ProtectedRoute roles={staffRoles}>
                        <TenantDetailPage />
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
                    path="/leases/:id"
                    element={
                      <ProtectedRoute roles={staffRoles}>
                        <LeaseDetailPage />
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

                  <Route path="/overview" element={<OverviewPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </CurrencyScope>
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
