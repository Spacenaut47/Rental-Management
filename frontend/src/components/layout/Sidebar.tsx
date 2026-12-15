import { NavLink } from "react-router-dom";
import type { NavItem } from "../../lib/navigation";
import { navigationSectionsFor } from "../../lib/navigation";
import { useAppSelector } from "../../app/hooks";

function NavItems({ items }: { items: NavItem[] }) {
  return (
    <ul className="space-y-1 p-3">
      {items.map(({ to, label, icon: Icon, preload }) => (
        <li key={to}>
          <NavLink
            to={to}
            onMouseEnter={() => void preload?.().catch(() => undefined)}
            onFocus={() => void preload?.().catch(() => undefined)}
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
        </li>
      ))}
    </ul>
  );
}

export default function Sidebar() {
  const role = useAppSelector((s) => s.auth.user?.role);
  const sections = navigationSectionsFor(role);

  return (
    <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-64 shrink-0 overflow-y-auto border-r border-line bg-surface md:block">
      <nav aria-label="Sidebar navigation">
        {sections.map((section, index) => (
          <div key={section.heading}>
            <div
              className={
                index === 0 ? "border-b border-line px-5 py-4" : "border-t border-line px-5 py-3"
              }
            >
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                {section.heading}
              </p>
            </div>
            <NavItems items={section.items} />
          </div>
        ))}
      </nav>
    </aside>
  );
}
