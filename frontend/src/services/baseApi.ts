import axios, { AxiosHeaders } from "axios";
import type { AxiosRequestConfig } from "axios";
import { createApi } from "@reduxjs/toolkit/query/react";
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";
import type { RootState } from "../app/store";
import { logout } from "../features/auth/authSlice";
import { refreshAccessToken } from "./authSession";
import { httpClient } from "./httpClient";

const ANONYMOUS_AUTH_PATHS = [
  "/auth/login",
  "/auth/refresh",
  "/auth/logout",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/tenant-invitations/accept",
  "/tenant-invitations/validate",
];

function shouldAttemptRefresh(url: string, token: string | null): token is string {
  if (!token) return false;
  const normalized = url.split("?")[0]?.toLowerCase() ?? "";
  return !ANONYMOUS_AUTH_PATHS.some((path) => normalized === path || normalized.endsWith(path));
}

function toBaseQueryError(error: unknown): { error: FetchBaseQueryError } {
  if (axios.isAxiosError(error) && error.response) {
    return { error: { status: error.response.status, data: error.response.data } };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { error: { status: "FETCH_ERROR", error: message } };
}

/**
 * RTK Query base query backed by Axios. It attaches the in-memory bearer token,
 * transparently refreshes once via the HttpOnly refresh cookie on 401 (with
 * single-flight deduplication), and logs out only if refresh or retry fails.
 */
const axiosBaseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
) => {
  const request: FetchArgs = typeof args === "string" ? { url: args } : args;
  const token = (api.getState() as RootState).auth.token;

  const execute = (bearerToken: string | null) => {
    const headers = new AxiosHeaders(request.headers as Record<string, string> | undefined);
    if (bearerToken) headers.set("Authorization", `Bearer ${bearerToken}`);
    else headers.delete("Authorization");

    const config: AxiosRequestConfig = {
      url: request.url,
      method: request.method ?? "GET",
      data: request.body,
      params: request.params,
      headers,
      signal: api.signal,
    };

    return httpClient.request(config);
  };

  try {
    const response = await execute(token);
    return { data: response.data === "" ? undefined : response.data };
  } catch (error) {
    if (!axios.isAxiosError(error) || !error.response || error.response.status !== 401) {
      return toBaseQueryError(error);
    }

    if (!shouldAttemptRefresh(request.url, token)) {
      if (token) api.dispatch(logout());
      return toBaseQueryError(error);
    }

    const refreshedToken = await refreshAccessToken(
      api.dispatch,
      () => (api.getState() as RootState).auth.token,
      token,
    );

    if (!refreshedToken) {
      api.dispatch(logout());
      return toBaseQueryError(error);
    }

    try {
      const retryResponse = await execute(refreshedToken);
      return { data: retryResponse.data === "" ? undefined : retryResponse.data };
    } catch (retryError) {
      if (axios.isAxiosError(retryError) && retryError.response?.status === 401) {
        api.dispatch(logout());
      }
      return toBaseQueryError(retryError);
    }
  }
};

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: axiosBaseQuery,
  tagTypes: [
    "Property",
    "Tenant",
    "Unit",
    "Lease",
    "Payment",
    "Invoice",
    "Maintenance",
    "Me",
    "Audit",
    "Document",
    "Dashboard",
  ],
  endpoints: () => ({}),
});
