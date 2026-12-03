import type React from "react";
import { Navigate } from "react-router-dom";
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

  if (!token) return <Navigate to="/login" replace />;

  if (roles && (!user || !roles.includes(user.role))) {
    const destination = user?.role === "Tenant" ? "/tenant" : "/";
    return <Navigate to={destination} replace />;
  }

  return children;
}
