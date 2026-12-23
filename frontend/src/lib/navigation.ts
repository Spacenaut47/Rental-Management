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
  /**
   * Starts loading the route's lazy chunk (see routes/Router.tsx). Called
   * on hover/focus of the nav link so the chunk is ready by click time.
   * The dynamic imports must stay in sync with the lazy() calls in Router.
   */
  preload?: () => Promise<unknown>;
}

export const navigation: NavItem[] = [
  {
    to: "/",
    label: "Dashboard",
    icon: LayoutDashboard,
    preload: () => import("../pages/Dashboard"),
  },
  {
    to: "/properties",
    label: "Properties",
    icon: Building2,
    preload: () => import("../pages/PropertiesPage"),
  },
  {
    to: "/tenants",
    label: "Tenants",
    icon: Users,
    preload: () => import("../pages/TenantsPage"),
  },
  {
    to: "/units",
    label: "Units",
    icon: DoorOpen,
    preload: () => import("../pages/UnitsPage"),
  },
  {
    to: "/leases",
    label: "Leases",
    icon: FileText,
    preload: () => import("../pages/LeasesPage"),
  },
  {
    to: "/payments",
    label: "Payments",
    icon: Wallet,
    preload: () => import("../pages/PaymentsPage"),
  },
  {
    to: "/maintenance",
    label: "Maintenance",
    icon: Wrench,
    preload: () => import("../pages/MaintenancePage"),
  },
  {
    to: "/documents",
    label: "Documents",
    icon: FileSignature,
    preload: () => import("../pages/DocumentsPage"),
  },
  {
    to: "/invitations",
    label: "Invitations",
    icon: Mail,
    managerOnly: true,
    preload: () => import("../pages/InvitationsPage"),
  },
  {
    to: "/admin/audit",
    label: "Audit",
    icon: ScrollText,
    adminOnly: true,
    preload: () => import("../pages/AdminAuditPage"),
  },
];

export const tenantLinks: NavItem[] = [
  {
    to: "/tenant",
    label: "My portal",
    icon: UserRound,
    preload: () => import("../pages/TenantPortalPage"),
  },
];

export const workspaceLinks = navigation.filter(
  (item) => !item.adminOnly && !item.managerOnly && item.to !== "/",
);
export const managerLinks = navigation.filter((item) => item.managerOnly);
export const adminLinks = navigation.filter((item) => item.adminOnly);

export type NavSection = {
  heading: string;
  items: NavItem[];
};

export function navigationSectionsFor(role?: Role): NavSection[] {
  if (role === "Tenant") {
    return [{ heading: "Workspace", items: tenantLinks }];
  }

  const byPath = new Map(navigation.map((item) => [item.to, item]));
  const pick = (paths: string[]) =>
    paths.map((path) => byPath.get(path)).filter((item): item is NavItem => item !== undefined);

  const operations = pick(["/maintenance"]);
  if (role === "Admin" || role === "Manager") {
    operations.push(...pick(["/invitations"]));
  }
  if (role === "Admin") {
    operations.push(...pick(["/admin/audit"]));
  }

  return [
    { heading: "Portfolio", items: pick(["/", "/properties", "/units", "/tenants"]) },
    { heading: "Finance & Legal", items: pick(["/leases", "/payments", "/documents"]) },
    { heading: "Operations", items: operations },
  ];
}

export function navigationFor(role?: Role): NavItem[] {
  if (role === "Tenant") return tenantLinks;
  return navigation.filter((item) => {
    if (item.adminOnly) return role === "Admin";
    if (item.managerOnly) return role === "Admin" || role === "Manager";
    return true;
  });
}
