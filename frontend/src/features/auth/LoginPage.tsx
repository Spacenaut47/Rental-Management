import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useLoginMutation } from "../../services/endpoints/authApi";
import { useAppDispatch } from "../../app/hooks";
import { setCredentials } from "./authSlice";
import Button from "../../components/ui/Button";
import AuthShell from "../../components/layout/AuthShell";
import { normalizeRole } from "../../lib/roles";
import { getErrorMessage } from "../../lib/errors";

const AUTH_PATHS = [
  "/login",
  "/register",
  "/accept-invitation",
  "/forgot-password",
  "/reset-password",
];

/** Returns the in-app path the user was heading to, or "/" when it is missing or unsafe. */
function redirectTarget(state: unknown): string {
  const from = (state as { from?: { pathname?: unknown; search?: unknown; hash?: unknown } } | null)
    ?.from;
  const pathname = typeof from?.pathname === "string" ? from.pathname : "";
  if (!pathname.startsWith("/") || pathname.startsWith("//") || pathname.startsWith("/\\")) {
    return "/";
  }
  if (AUTH_PATHS.includes(pathname)) return "/";
  const search = typeof from?.search === "string" ? from.search : "";
  const hash = typeof from?.hash === "string" ? from.hash : "";
  return `${pathname}${search}${hash}`;
}

export default function LoginPage() {
  const [usernameOrEmail, setUser] = useState(import.meta.env.DEV ? "admin" : "");
  const [password, setPass] = useState(import.meta.env.DEV ? "Admin@12345" : "");
  const [login, { isLoading }] = useLoginMutation();
  const dispatch = useAppDispatch();
  const nav = useNavigate();
  const location = useLocation();
  const [localError, setLocalError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!usernameOrEmail.trim() || !password) {
      setLocalError("Username/email and password are required.");
      return;
    }

    try {
      const res = await login({ usernameOrEmail, password }).unwrap();
      dispatch(
        setCredentials({
          token: res.accessToken,
          user: {
            userId: res.userId,
            username: res.username,
            email: res.email,
            role: normalizeRole(res.role),
          },
        }),
      );
      nav(redirectTarget(location.state), { replace: true });
    } catch (err) {
      console.error("Login error:", err);
      setLocalError(getErrorMessage(err, "Invalid credentials or server error."));
    }
  };

  return (
    <AuthShell
      title="Login"
      subtitle="Sign in to manage your rental portfolio."
      footer={
        <div className="space-y-1.5">
          <p>
            Have an invitation?{" "}
            <Link to="/accept-invitation" className="font-medium text-brand hover:underline">
              Accept invitation
            </Link>
          </p>
          <p>
            New to RentalManager?{" "}
            <Link to="/overview" className="font-medium text-brand hover:underline">
              Explore platform overview
            </Link>
          </p>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="field">
          <label htmlFor="login-username" className="field-label">
            Username or Email
          </label>
          <input
            id="login-username"
            className="field-input"
            placeholder="Username or Email"
            autoComplete="username"
            value={usernameOrEmail}
            onChange={(e) => setUser(e.target.value)}
          />
        </div>

        <div className="field">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="login-password" className="field-label">
              Password
            </label>
            <Link to="/forgot-password" className="text-xs font-medium text-brand hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              className="field-input pr-10"
              placeholder="Password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPass(e.target.value)}
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-muted transition hover:text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {localError ? (
          <p
            role="alert"
            className="rounded-lg bg-danger-soft px-3 py-2 text-sm whitespace-pre-line text-danger-dark"
          >
            {localError}
          </p>
        ) : null}

        <Button disabled={isLoading} className="w-full">
          {isLoading ? "Signing in..." : "Sign In"}
        </Button>
      </form>
    </AuthShell>
  );
}
