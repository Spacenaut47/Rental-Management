import { baseApi } from "../baseApi";
import type { Role } from "../../types/auth";

export type AuthResponse = {
  accessToken: string;
  expiresAtUtc: string;
  userId: number;
  username: string;
  email: string;
  role: Role;
};

type LoginRequest = { usernameOrEmail: string; password: string };
type AcceptInvitationRequest = { token: string; username: string; password: string };
type ForgotPasswordRequest = { emailOrUsername: string };
type ResetPasswordRequest = { token: string; newPassword: string };
export type InvitationValidation = {
  firstName: string;
  lastName: string;
  email: string;
  expiresAtUtc: string;
};

export const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    login: build.mutation<AuthResponse, LoginRequest>({
      query: (body) => ({ url: "/auth/login", method: "POST", body }),
    }),
    refresh: build.mutation<AuthResponse, void>({
      query: () => ({ url: "/auth/refresh", method: "POST" }),
    }),
    logout: build.mutation<void, void>({
      query: () => ({ url: "/auth/logout", method: "POST" }),
    }),
    me: build.query<
      { id: number; username: string; email: string; role: Role; createdAt: string },
      void
    >({
      query: () => ({ url: "/auth/me" }),
      providesTags: ["Me"],
    }),
    validateInvitation: build.query<InvitationValidation, string>({
      query: (token) => ({
        url: `/tenant-invitations/validate?token=${encodeURIComponent(token)}`,
      }),
    }),
    acceptInvitation: build.mutation<AuthResponse, AcceptInvitationRequest>({
      query: (body) => ({ url: "/tenant-invitations/accept", method: "POST", body }),
    }),
    forgotPassword: build.mutation<{ message: string }, ForgotPasswordRequest>({
      query: (body) => ({ url: "/auth/forgot-password", method: "POST", body }),
    }),
    resetPassword: build.mutation<void, ResetPasswordRequest>({
      query: (body) => ({ url: "/auth/reset-password", method: "POST", body }),
    }),
  }),
});

export const {
  useLoginMutation,
  useMeQuery,
  useValidateInvitationQuery,
  useAcceptInvitationMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
} = authApi;
