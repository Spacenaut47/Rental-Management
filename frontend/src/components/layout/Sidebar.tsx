import { NavLink, useMatch } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { NavItem } from "../../lib/navigation";
import { navigationSectionsFor } from "../../lib/navigation";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { prefetchRoute } from "../../lib/prefetch";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";
import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

function SidebarNavItem({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const { to, label, icon: Icon, preload } = item;
  const dispatch = useAppDispatch();
  const isActive = Boolean(useMatch({ path: to, end: to === "/" }));

  const warmRoute = () => {
    void preload?.().catch(() => undefined);
    if (!isActive) prefetchRoute(dispatch, to);
  };

  const link = (
    <NavLink
      to={to}
      onMouseEnter={warmRoute}
      onFocus={warmRoute}
      className={cn(
        "flex items-center rounded-lg text-sm font-medium transition-colors",
        collapsed ? "mx-auto h-10 w-10 justify-center" : "gap-3 px-3 py-2",
        isActive
          ? "bg-brand-soft font-semibold text-brand-dark"
          : "text-muted hover:bg-surface-muted hover:text-ink",
      )}
    >
      <Icon
        className={cn("h-4 w-4 shrink-0", isActive ? "text-brand" : "text-muted")}
        aria-hidden="true"
      />
      <span className={collapsed ? "sr-only" : undefined}>{label}</span>
    </NavLink>
  );

  if (!collapsed) return link;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

export default function Sidebar() {
  const role = useAppSelector((s) => s.auth.user?.role);
  const sections = navigationSectionsFor(role);
  const { collapsed, toggle } = useSidebarCollapsed();

  const toggleButton = (
    <button
      type="button"
      onClick={toggle}
      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      aria-expanded={!collapsed}
      className={cn(
        "flex items-center rounded-lg text-xs font-medium text-muted transition hover:bg-surface-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none",
        collapsed ? "mx-auto h-10 w-10 justify-center" : "w-full gap-2 px-2.5 py-2",
      )}
    >
      {collapsed ? (
        <PanelLeftOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <>
          <PanelLeftClose className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Collapse sidebar</span>
        </>
      )}
    </button>
  );

  return (
    <aside
      className={cn(
        "sticky top-14 hidden h-[calc(100vh-3.5rem)] shrink-0 flex-col overflow-y-auto border-r border-line bg-surface transition-[width] duration-200 md:flex",
        collapsed ? "w-[4.25rem]" : "w-64",
      )}
    >
      <TooltipProvider delayDuration={200}>
        <nav aria-label="Sidebar navigation" className="flex-1">
          {sections.map((section, index) => (
            <div key={section.heading}>
              {collapsed ? (
                index > 0 ? (
                  <Separator className="mx-auto my-1 w-8" />
                ) : null
              ) : (
                <div
                  className={
                    index === 0
                      ? "border-b border-line px-5 py-4"
                      : "border-t border-line px-5 py-3"
                  }
                >
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                    {section.heading}
                  </p>
                </div>
              )}
              <div className={collapsed ? "space-y-1 px-2 py-2" : "space-y-1 p-3"}>
                {section.items.map((item) => (
                  <SidebarNavItem key={item.to} item={item} collapsed={collapsed} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-2">
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>{toggleButton}</TooltipTrigger>
              <TooltipContent side="right">Expand sidebar</TooltipContent>
            </Tooltip>
          ) : (
            toggleButton
          )}
        </div>
      </TooltipProvider>
    </aside>
  );
}
