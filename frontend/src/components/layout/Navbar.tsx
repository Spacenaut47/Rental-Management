import { useCallback, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Building2, ChevronDown, Compass, LogIn, LogOut, Mail, Menu } from "lucide-react";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import { Badge } from "../ui/badge";
import UserAvatar from "../ui/UserAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import CommandPalette from "./CommandPalette";
import CurrencySelect from "./CurrencySelect";
import KeyboardShortcutsModal from "./KeyboardShortcutsModal";
import SiteClock from "./SiteClock";
import ThemeSwitcher from "./ThemeSwitcher";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { logoutSession } from "../../services/authSession";
import useKeyboardShortcuts from "../../hooks/useKeyboardShortcuts";
import { navigationSectionsFor } from "../../lib/navigation";

export default function Navbar() {
  const { user } = useAppSelector((s) => s.auth);
  const dispatch = useAppDispatch();
  const [menuOpen, setMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLElement | null>(null);
  const openShortcuts = useCallback(() => {
    const active = document.activeElement;
    setReturnFocusTo(active instanceof HTMLElement ? active : null);
    setShortcutsOpen(true);
  }, []);
  useKeyboardShortcuts({
    onOpenHelp: openShortcuts,
    enabled: Boolean(user),
    role: user?.role,
  });

  return (
    <header
      className={
        user
          ? "sticky top-0 z-30 h-14 border-b border-line bg-surface/90 backdrop-blur"
          : "fixed inset-x-0 top-0 z-30 h-14 border-b border-line/80 bg-surface/95 backdrop-blur-md"
      }
    >
      <div
        className={
          user
            ? "flex h-full w-full items-center justify-between gap-2 px-3 sm:gap-4 sm:px-5"
            : "flex h-full w-full items-center justify-between gap-2 px-4 sm:px-6"
        }
      >
        {user ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
              className="inline-flex items-center justify-center rounded-lg p-2 text-muted ring-1 ring-line transition hover:text-brand md:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <Link
              to={user.role === "Tenant" ? "/tenant" : "/"}
              aria-label={user.role === "Tenant" ? "My portal" : "Dashboard"}
              title={user.role === "Tenant" ? "My portal" : "Dashboard"}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand text-white shadow-xs transition hover:bg-brand-dark focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </Link>
            <CommandPalette onShowShortcuts={openShortcuts} />
          </div>
        ) : (
          <Link
            to="/overview"
            className="flex min-w-0 items-center gap-2 font-display text-[1.15rem] font-semibold tracking-tight"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand text-white shadow-sm">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="truncate">
              Rental<span className="text-brand">Manager</span>
            </span>
          </Link>
        )}
        <nav aria-label="Primary" className="flex shrink-0 items-center gap-1.5 text-sm sm:gap-2">
          <SiteClock />
          {user ? (
            <>
              <span className="hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
              <ThemeSwitcher />
              <CurrencySelect />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="hidden items-center gap-1.5 rounded-lg px-2 py-1 text-muted transition hover:bg-surface-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none sm:inline-flex"
                  >
                    <UserAvatar name={user.username} seed={user.email} size="sm" />
                    <span>Hi, {user.username}</span>
                    <Badge variant="secondary">{user.role}</Badge>
                    <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar name={user.username} seed={user.email} size="md" />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm font-medium text-foreground">
                          {user.username}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to={user.role === "Tenant" ? "/tenant" : "/"}>
                      {user.role === "Tenant" ? "My portal" : "Dashboard"}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void logoutSession(dispatch)}>
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Logout"
                onClick={() => void logoutSession(dispatch)}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden lg:inline">Logout</span>
              </Button>
            </>
          ) : (
            <>
              <ThemeSwitcher />
              <Link
                to="/overview"
                aria-label="Overview"
                className="flex items-center gap-1.5 text-muted transition hover:text-brand"
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Overview</span>
              </Link>
              <Link
                to="/login"
                className="flex items-center gap-1.5 text-muted transition hover:text-brand"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Login
              </Link>
              <Link
                to="/accept-invitation"
                aria-label="Accept invitation"
                className="flex items-center gap-1.5 text-muted transition hover:text-brand"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Accept invitation</span>
              </Link>
            </>
          )}
        </nav>
      </div>
      {user ? (
        <Modal open={menuOpen} title="Navigation" onClose={() => setMenuOpen(false)}>
          <nav aria-label="Mobile navigation" className="space-y-4">
            {navigationSectionsFor(user.role).map((section) => (
              <div key={section.heading}>
                <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">
                  {section.heading}
                </p>
                <ul className="space-y-1">
                  {section.items.map(({ to, label, icon: Icon, preload }) => (
                    <li key={to}>
                      <NavLink
                        to={to}
                        onClick={() => setMenuOpen(false)}
                        onFocus={() => void preload?.().catch(() => undefined)}
                        className={({ isActive }) =>
                          `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                            isActive
                              ? "bg-brand-soft font-semibold text-brand-dark"
                              : "text-muted hover:bg-surface-muted hover:text-ink"
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{label}</span>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </Modal>
      ) : null}
      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        role={user?.role}
        returnFocusTo={returnFocusTo}
      />
    </header>
  );
}
