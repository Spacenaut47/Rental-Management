import {
  Building2,
  DoorOpen,
  FileText,
  LayoutDashboard,
  ScrollText,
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
}

export const navigation: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/properties", label: "Properties", icon: Building2 },
  { to: "/tenants", label: "Tenants", icon: Users },
  { to: "/units", label: "Units", icon: DoorOpen },
  { to: "/leases", label: "Leases", icon: FileText },
  { to: "/payments", label: "Payments", icon: Wallet },
  { to: "/maintenance", label: "Maintenance", icon: Wrench },
  { to: "/admin/audit", label: "Audit", icon: ScrollText, adminOnly: true },
];

export const workspaceLinks = navigation.filter((item) => !item.adminOnly && item.to !== "/");
export const adminLinks = navigation.filter((item) => item.adminOnly);

export function navigationFor(role?: Role): NavItem[] {
  return navigation.filter((item) => !item.adminOnly || role === "Admin");
}
