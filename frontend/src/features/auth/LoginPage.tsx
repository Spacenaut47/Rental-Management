import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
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
        <>
          Have an invitation?{" "}
          <Link to="/accept-invitation" className="font-medium text-brand hover:underline">
            Accept invitation
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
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
          <label htmlFor="login-password" className="field-label">
            Password
          </label>
          <input
            id="login-password"
            className="field-input"
            placeholder="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPass(e.target.value)}
          />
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

        <p className="text-center text-sm">
          <Link to="/forgot-password" className="font-medium text-brand hover:underline">
            Forgot password?
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
