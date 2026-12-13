import { NavLink } from "react-router-dom";
import type { NavItem } from "../../lib/navigation";
import { adminLinks, managerLinks, tenantLinks, workspaceLinks } from "../../lib/navigation";
import { useAppSelector } from "../../app/hooks";

function NavItems({ items }: { items: NavItem[] }) {
  return (
    <nav className="space-y-1 p-3">
      {items.map(({ to, label, icon: Icon, preload }) => (
        <NavLink
          key={to}
          to={to}
          onMouseEnter={() => void preload?.()}
          onFocus={() => void preload?.()}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-brand-soft font-semibold text-brand-dark"
                : "text-muted hover:bg-surface-muted hover:text-ink"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? "text-brand" : "text-muted"}`}
                aria-hidden="true"
              />
              <span>{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

export default function Sidebar() {
  const role = useAppSelector((s) => s.auth.user?.role);

  return (
    <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-64 shrink-0 overflow-y-auto border-r border-line bg-surface md:block">
      <div className="border-b border-line px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted">Workspace</p>
      </div>
      <NavItems items={role === "Tenant" ? tenantLinks : workspaceLinks} />
      {role === "Admin" || role === "Manager" ? (
        <>
          <div className="border-t border-line px-5 py-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">
              Tenant access
            </p>
          </div>
          <NavItems items={managerLinks} />
        </>
      ) : null}
      {role === "Admin" ? (
        <>
          <div className="border-t border-line px-5 py-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">
              Administration
            </p>
          </div>
          <NavItems items={adminLinks} />
        </>
      ) : null}
    </aside>
  );
}
