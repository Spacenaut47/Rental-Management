import { Link } from "react-router-dom";
import { Building2, LogIn, LogOut, Mail } from "lucide-react";
import Button from "../ui/Button";
import CommandPalette from "./CommandPalette";
import SiteClock from "./SiteClock";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { logout } from "../../features/auth/authSlice";

export default function Navbar() {
  const { user } = useAppSelector((s) => s.auth);
  const dispatch = useAppDispatch();

  return (
    <header className="sticky top-0 z-20 h-14 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-4">
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2 font-display text-[1.15rem] font-semibold tracking-tight"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand text-white shadow-sm">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="truncate">
            Rental<span className="text-brand">Manager</span>
          </span>
        </Link>
        <nav className="flex items-center gap-2 text-sm sm:gap-3">
          <SiteClock />
          {user ? (
            <Link
              to={user.role === "Tenant" ? "/tenant" : "/properties"}
              className="text-muted transition hover:text-brand"
            >
              {user.role === "Tenant" ? "My portal" : "Properties"}
            </Link>
          ) : null}
          {user ? (
            <>
              <CommandPalette />
              <span className="hidden text-muted sm:inline">
                Hi, {user.username} ({user.role})
              </span>
              <Button variant="secondary" aria-label="Logout" onClick={() => dispatch(logout())}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Logout</span>
              </Button>
            </>
          ) : (
            <>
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
    </header>
  );
}
