import type React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAppSelector } from "../../app/hooks";
import type { Role } from "../../types/auth";

export default function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactElement;
  roles?: Role[];
}) {
  const token = useAppSelector((s) => s.auth.token);
  const user = useAppSelector((s) => s.auth.user);
  const location = useLocation();

  if (!token || !user) return <Navigate to="/login" replace state={{ from: location }} />;

  if (roles && !roles.includes(user.role)) {
    const destination = user.role === "Tenant" ? "/tenant" : "/";
    return <Navigate to={destination} replace />;
  }

  return children;
}
