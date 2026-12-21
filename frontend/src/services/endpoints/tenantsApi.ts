import { baseApi } from "../baseApi";
import type { ListParams, PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";

export interface Tenant {
  id: number;
  code?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  createdAt: string;
  updatedAt?: string | null;
}
export interface TenantCreate {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
}

export const tenantsApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listTenants: b.query<PagedResult<Tenant>, ListParams | void>({
      query: (params) => ({ url: `/tenants${queryString({ ...(params || {}) })}` }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((t) => ({ type: "Tenant" as const, id: t.id })),
        { type: "Tenant" as const, id: "LIST" },
      ],
    }),
    getTenant: b.query<Tenant, number>({
      query: (id) => ({ url: `/tenants/${id}` }),
      providesTags: (_res, _err, id) => [{ type: "Tenant" as const, id }],
    }),
    createTenant: b.mutation<Tenant, TenantCreate>({
      query: (body) => ({ url: "/tenants", method: "POST", body }),
      invalidatesTags: [{ type: "Tenant", id: "LIST" }, "Dashboard", { type: "Audit", id: "LIST" }],
    }),
    updateTenant: b.mutation<Tenant, { id: number; body: TenantCreate }>({
      query: ({ id, body }) => ({ url: `/tenants/${id}`, method: "PUT", body }),
      invalidatesTags: (_res, _err, arg) => [
        { type: "Tenant", id: arg.id },
        { type: "Tenant", id: "LIST" },
        { type: "Audit", id: "LIST" },
      ],
    }),
    deleteTenant: b.mutation<void, number>({
      query: (id) => ({ url: `/tenants/${id}`, method: "DELETE" }),
      invalidatesTags: (_res, _err, id) => [
        { type: "Tenant", id },
        { type: "Tenant", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListTenantsQuery,
  useGetTenantQuery,
  useCreateTenantMutation,
  useUpdateTenantMutation,
  useDeleteTenantMutation,
} = tenantsApi;
