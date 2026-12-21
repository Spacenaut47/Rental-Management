import { useCallback } from "react";
import axios from "axios";
import type { AxiosRequestConfig, AxiosResponse } from "axios";
import { useStore } from "react-redux";
import { useAppDispatch } from "../app/hooks";
import type { RootState } from "../app/store";
import { logout } from "../features/auth/authSlice";
import { refreshAccessToken } from "../services/authSession";
import { httpClient } from "../services/httpClient";

/**
 * Axios request helper for downloads that cannot go through RTK Query.
 * Attaches the in-memory bearer token, transparently refreshes once via the
 * HttpOnly refresh cookie on 401, and logs out only if refresh or retry fails.
 */
export default function useAuthHttp() {
  const store = useStore<RootState>();
  const dispatch = useAppDispatch();

  return useCallback(
    async <T = unknown>(config: AxiosRequestConfig): Promise<AxiosResponse<T>> => {
      const token = store.getState().auth.token;
      const execute = (bearerToken: string | null) => {
        const headers = { ...(config.headers as Record<string, string> | undefined) };
        if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
        else delete headers.Authorization;
        return httpClient.request<T>({ ...config, headers });
      };

      try {
        return await execute(token);
      } catch (error) {
        if (!axios.isAxiosError(error) || error.response?.status !== 401 || !token) {
          throw error;
        }

        const refreshedToken = await refreshAccessToken(
          dispatch,
          () => store.getState().auth.token,
          token,
        );

        if (!refreshedToken) {
          dispatch(logout());
          throw error;
        }

        try {
          return await execute(refreshedToken);
        } catch (retryError) {
          if (axios.isAxiosError(retryError) && retryError.response?.status === 401) {
            dispatch(logout());
          }
          throw retryError;
        }
      }
    },
    [dispatch, store],
  );
}
