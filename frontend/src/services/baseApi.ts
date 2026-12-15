import axios, { AxiosHeaders } from "axios";
import type { AxiosRequestConfig } from "axios";
import { createApi } from "@reduxjs/toolkit/query/react";
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";
import type { RootState } from "../app/store";
import { logout } from "../features/auth/authSlice";
import { httpClient } from "./httpClient";

/**
 * RTK Query base query backed by Axios. It attaches the bearer token and, like
 * the previous fetch-based implementation, logs the user out when an expired or
 * revoked token produces a 401 instead of leaving the UI on failing requests.
 */
const axiosBaseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
) => {
  const request: FetchArgs = typeof args === "string" ? { url: args } : args;
  const token = (api.getState() as RootState).auth.token;

  const headers = new AxiosHeaders(request.headers as Record<string, string> | undefined);
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const config: AxiosRequestConfig = {
    url: request.url,
    method: request.method ?? "GET",
    data: request.body,
    params: request.params,
    headers,
    signal: api.signal,
  };

  try {
    const response = await httpClient.request(config);
    return { data: response.data === "" ? undefined : response.data };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      if (error.response.status === 401 && token) api.dispatch(logout());
      return { error: { status: error.response.status, data: error.response.data } };
    }

    const message = error instanceof Error ? error.message : String(error);
    return { error: { status: "FETCH_ERROR", error: message } };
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
    "Maintenance",
    "Me",
    "Audit",
    "Document",
    "Dashboard",
  ],
  endpoints: () => ({}),
});
