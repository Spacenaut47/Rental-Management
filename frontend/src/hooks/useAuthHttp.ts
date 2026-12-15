import { useCallback } from "react";
import axios from "axios";
import type { AxiosRequestConfig, AxiosResponse } from "axios";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { logout } from "../features/auth/authSlice";
import { httpClient } from "../services/httpClient";

/**
 * Axios request helper for downloads that cannot go through RTK Query.
 * Attaches the bearer token and, like the RTK Query base query, logs the user
 * out when the API answers 401 for an authenticated session.
 */
export default function useAuthHttp() {
  const token = useAppSelector((state) => state.auth.token);
  const dispatch = useAppDispatch();

  return useCallback(
    async <T = unknown>(config: AxiosRequestConfig): Promise<AxiosResponse<T>> => {
      const headers = { ...(config.headers as Record<string, string> | undefined) };
      if (token) headers.Authorization = `Bearer ${token}`;

      try {
        return await httpClient.request<T>({ ...config, headers });
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 401 && token) {
          dispatch(logout());
        }
        throw error;
      }
    },
    [token, dispatch],
  );
}
