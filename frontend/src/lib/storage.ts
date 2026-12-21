// src/lib/storage.ts
const LEGACY_TOKEN_KEY = "rm_token";
const LEGACY_USER_KEY = "rm_user";

/**
 * Removes any legacy persisted credentials from localStorage. Access tokens are
 * kept strictly in memory and rotated via HttpOnly refresh cookies.
 */
export const clearAuth = () => {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_USER_KEY);
  } catch (err) {
    console.warn("clearAuth: failed to clear stored credentials", err);
  }
};
