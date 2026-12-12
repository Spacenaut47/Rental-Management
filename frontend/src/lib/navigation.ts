import {
  Building2,
  DoorOpen,
  FileSignature,
  FileText,
  LayoutDashboard,
  Mail,
  ScrollText,
  UserRound,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Role } from "../types/auth";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  managerOnly?: boolean;
}

export const navigation: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/properties", label: "Properties", icon: Building2 },
  { to: "/tenants", label: "Tenants", icon: Users },
  { to: "/units", label: "Units", icon: DoorOpen },
  { to: "/leases", label: "Leases", icon: FileText },
  { to: "/payments", label: "Payments", icon: Wallet },
  { to: "/maintenance", label: "Maintenance", icon: Wrench },
  { to: "/documents", label: "Documents", icon: FileSignature },
  { to: "/invitations", label: "Invitations", icon: Mail, managerOnly: true },
  { to: "/admin/audit", label: "Audit", icon: ScrollText, adminOnly: true },
];

export const tenantLinks: NavItem[] = [{ to: "/tenant", label: "My portal", icon: UserRound }];

export const workspaceLinks = navigation.filter(
  (item) => !item.adminOnly && !item.managerOnly && item.to !== "/",
);
export const managerLinks = navigation.filter((item) => item.managerOnly);
export const adminLinks = navigation.filter((item) => item.adminOnly);

export function navigationFor(role?: Role): NavItem[] {
  if (role === "Tenant") return tenantLinks;
  return navigation.filter((item) => {
    if (item.adminOnly) return role === "Admin";
    if (item.managerOnly) return role === "Admin" || role === "Manager";
    return true;
  });
}
