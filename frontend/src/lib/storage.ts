// src/lib/storage.ts
import { normalizeRole } from "./roles";
import type { AuthUser } from "../types/auth";

const TOKEN_KEY = "rm_token";
const USER_KEY = "rm_user";

const isAuthUser = (value: unknown): value is AuthUser => {
  if (!value || typeof value !== "object") return false;
  const user = value as Record<string, unknown>;
  return (
    typeof user.userId === "number" &&
    typeof user.username === "string" &&
    typeof user.email === "string"
  );
};

export const saveAuth = (token: string, user: unknown) => {
  try {
    const stored =
      user && typeof user === "object"
        ? { ...(user as Record<string, unknown>), role: normalizeRole((user as AuthUser).role) }
        : user;
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(stored));
  } catch (err) {
    // Storage can be unavailable or full; the session simply will not persist.
    console.warn("saveAuth: failed to persist credentials", err);
  }
};

export const clearAuth = () => {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch (err) {
    console.warn("clearAuth: failed to clear stored credentials", err);
  }
};

/**
 * Restores the persisted session. A token without a valid user (or the other
 * way round) is treated as signed out so the UI never ends up half
 * authenticated, and the unusable leftovers are cleared.
 */
export const loadAuth = (): { token: string | null; user: AuthUser | null } => {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const raw = localStorage.getItem(USER_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (token && isAuthUser(parsed)) {
      return { token, user: { ...parsed, role: normalizeRole(parsed.role) } };
    }
    if (token || raw) clearAuth();
    return { token: null, user: null };
  } catch (err) {
    console.warn("loadAuth: unreadable stored session — clearing it", err);
    clearAuth();
    return { token: null, user: null };
  }
};
