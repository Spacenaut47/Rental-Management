import { Fragment } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { navigation, tenantLinks } from "@/lib/navigation";
import { useAppSelector } from "@/app/hooks";

const allNav = [...navigation, ...tenantLinks];

export default function AppBreadcrumbs() {
  const { pathname } = useLocation();
  const role = useAppSelector((s) => s.auth.user?.role);

  if (
    pathname === "/" ||
    (role === "Tenant" && pathname === "/tenant") ||
    /^\/(properties|tenants|leases)\/[^/]+$/.test(pathname)
  ) {
    return null;
  }

  const matched = allNav.find((item) => item.to !== "/" && pathname.startsWith(item.to));
  const segments = pathname.split("/").filter(Boolean);

  const crumbs: Array<{ label: string; to?: string }> = [
    {
      label: role === "Tenant" ? "My portal" : "Dashboard",
      to: role === "Tenant" ? "/tenant" : "/",
    },
  ];

  if (matched) {
    if (matched.adminOnly) {
      crumbs.push({ label: "Admin" });
    }
    crumbs.push({ label: matched.label });
  } else if (segments.length > 0) {
    const fallback = segments[segments.length - 1];
    crumbs.push({ label: fallback.charAt(0).toUpperCase() + fallback.slice(1) });
  }

  return (
    <div className="border-b border-line/70 bg-canvas/70 px-4 py-2 sm:px-6 lg:px-8">
      <Breadcrumb>
        <BreadcrumbList>
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <Fragment key={`${crumb.label}-${index}`}>
                {index > 0 ? <BreadcrumbSeparator /> : null}
                <BreadcrumbItem>
                  {isLast || !crumb.to ? (
                    <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild>
                      <Link to={crumb.to}>{crumb.label}</Link>
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  );
}
