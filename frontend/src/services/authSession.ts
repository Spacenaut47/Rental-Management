import type { ThunkDispatch, UnknownAction } from "@reduxjs/toolkit";
import { logout, setCredentials, setInitialized } from "../features/auth/authSlice";
import { normalizeRole } from "../lib/roles";
import { clearAuth } from "../lib/storage";
import type { AuthState } from "../types/auth";
import type { AuthResponse } from "./endpoints/authApi";
import { httpClient } from "./httpClient";

type AppDispatchLike = ThunkDispatch<unknown, unknown, UnknownAction>;

let inflightRefresh: Promise<string | null> | null = null;

function isValidAuthResponse(data: unknown): data is AuthResponse {
  if (!data || typeof data !== "object") return false;
  const candidate = data as Record<string, unknown>;
  return (
    typeof candidate.accessToken === "string" &&
    candidate.accessToken.length > 0 &&
    typeof candidate.userId === "number" &&
    typeof candidate.username === "string" &&
    typeof candidate.email === "string"
  );
}

function runSingleFlightRefresh(dispatch: AppDispatchLike): Promise<string | null> {
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    try {
      const response = await httpClient.post<AuthResponse>("/auth/refresh");
      if (!isValidAuthResponse(response.data)) return null;

      dispatch(
        setCredentials({
          token: response.data.accessToken,
          user: {
            userId: response.data.userId,
            username: response.data.username,
            email: response.data.email,
            role: normalizeRole(response.data.role),
          },
        }),
      );
      return response.data.accessToken;
    } catch {
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

/**
 * Refreshes the in-memory access token using the HttpOnly refresh cookie.
 * Concurrent callers share a single in-flight request, and callers whose
 * failed token has already been rotated reuse the newer token immediately.
 */
export async function refreshAccessToken(
  dispatch: AppDispatchLike,
  getToken: () => string | null,
  failedToken?: string | null,
): Promise<string | null> {
  if (failedToken) {
    const currentToken = getToken();
    if (currentToken && currentToken !== failedToken) {
      return currentToken;
    }
  }

  return runSingleFlightRefresh(dispatch);
}

/**
 * Restores an existing refresh-cookie session into memory on initial page load.
 */
export async function bootstrapSession(
  dispatch: AppDispatchLike,
  getAuthState: () => AuthState,
): Promise<void> {
  clearAuth();
  const { initialized, token } = getAuthState();
  if (initialized || token) {
    if (!initialized) dispatch(setInitialized());
    return;
  }

  const refreshed = await runSingleFlightRefresh(dispatch);
  if (!refreshed) {
    dispatch(setInitialized());
  }
}

/**
 * Revokes the refresh token on the server and clears in-memory auth state.
 */
export async function logoutSession(dispatch: AppDispatchLike): Promise<void> {
  try {
    await httpClient.post("/auth/logout");
  } catch {
    // Sign out locally even if the network request fails.
  } finally {
    dispatch(logout());
  }
}
