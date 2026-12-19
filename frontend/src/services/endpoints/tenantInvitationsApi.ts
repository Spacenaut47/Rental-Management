import { baseApi } from "../baseApi";
import type { PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";

export interface TenantInvitation {
  id: number;
  tenantId: number;
  email: string;
  createdBy: string;
  createdAtUtc: string;
  expiresAtUtc: string;
  acceptedAtUtc?: string | null;
  revokedAtUtc?: string | null;
  status: "Pending" | "Accepted" | "Revoked" | "Expired" | string;
}

export interface TenantInvitationCreated {
  id: number;
  tenantId: number;
  email: string;
  token: string;
  acceptUrl: string;
  expiresAtUtc: string;
}

export interface TenantInvitationListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  tenantId?: number;
}

export const tenantInvitationsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listTenantInvitations: build.query<
      PagedResult<TenantInvitation>,
      TenantInvitationListParams | void
    >({
      query: (params) => ({
        url: `/tenant-invitations${queryString({ ...(params || {}) })}`,
      }),
      providesTags: [{ type: "Tenant", id: "INVITATIONS" }],
    }),
    createTenantInvitation: build.mutation<TenantInvitationCreated, { tenantId: number }>({
      query: (body) => ({ url: "/tenant-invitations", method: "POST", body }),
      invalidatesTags: [
        { type: "Tenant", id: "INVITATIONS" },
        { type: "Audit", id: "LIST" },
      ],
    }),
    resendTenantInvitation: build.mutation<TenantInvitationCreated, number>({
      query: (id) => ({ url: `/tenant-invitations/${id}/resend`, method: "POST" }),
      invalidatesTags: [
        { type: "Tenant", id: "INVITATIONS" },
        { type: "Audit", id: "LIST" },
      ],
    }),
    revokeTenantInvitation: build.mutation<void, number>({
      query: (id) => ({ url: `/tenant-invitations/${id}/revoke`, method: "POST" }),
      invalidatesTags: [
        { type: "Tenant", id: "INVITATIONS" },
        { type: "Audit", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListTenantInvitationsQuery,
  useCreateTenantInvitationMutation,
  useResendTenantInvitationMutation,
  useRevokeTenantInvitationMutation,
} = tenantInvitationsApi;
