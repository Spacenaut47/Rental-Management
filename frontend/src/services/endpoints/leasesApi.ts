import { baseApi } from "../baseApi";
import type { ListParams, PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";

export interface LeaseTenant {
  tenantId: number;
  tenantName?: string | null;
  tenantEmail?: string | null;
  role: number;
}

export interface LeaseTenantInput {
  tenantId: number;
  role: number;
}

export interface Lease {
  id: number;
  code?: string;
  unitId: number;
  tenantId: number;
  propertyId?: number | null;
  propertyName?: string | null;
  unitNumber?: string | null;
  tenantName?: string | null;
  tenantEmail?: string | null;
  tenants?: LeaseTenant[];
  startDateUtc: string;
  endDateUtc: string;
  monthlyRent: number;
  securityDeposit: number;
  isActive: boolean;
  storedIsActive: boolean;
  createdAtUtc: string;
  concurrencyStamp?: string;
}
export interface LeaseCreate extends Omit<
  Lease,
  | "id"
  | "isActive"
  | "storedIsActive"
  | "startDateUtc"
  | "endDateUtc"
  | "createdAtUtc"
  | "tenants"
  | "concurrencyStamp"
> {
  tenants?: LeaseTenantInput[];
  startDateUtc: string; // ISO
  endDateUtc: string; // ISO
}
export type LeaseUpdate = LeaseCreate & { isActive: boolean; concurrencyStamp?: string };

export const leasesApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listLeases: b.query<
      PagedResult<Lease>,
      | (ListParams & { propertyId?: number; unitId?: number; tenantId?: number; active?: boolean })
      | void
    >({
      query: (params) => ({ url: `/leases${queryString({ ...(params || {}) })}` }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((l) => ({ type: "Lease" as const, id: l.id })),
        { type: "Lease" as const, id: "LIST" },
      ],
    }),
    getLease: b.query<Lease, number>({
      query: (id) => ({ url: `/leases/${id}` }),
      providesTags: (_res, _err, id) => [{ type: "Lease" as const, id }],
    }),
    createLease: b.mutation<Lease, LeaseCreate>({
      query: (body) => ({ url: "/leases", method: "POST", body }),
      invalidatesTags: [
        { type: "Lease", id: "LIST" },
        { type: "Payment", id: "SUMMARY" },
        "Unit",
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    updateLease: b.mutation<Lease, { id: number; body: LeaseUpdate }>({
      query: ({ id, body }) => ({ url: `/leases/${id}`, method: "PUT", body }),
      invalidatesTags: (_res, _err, arg) => [
        { type: "Lease", id: arg.id },
        { type: "Lease", id: "LIST" },
        { type: "Payment", id: "LIST" },
        { type: "Payment", id: "SUMMARY" },
        "Unit",
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    toggleLeaseActive: b.mutation<Lease, number>({
      query: (id) => ({ url: `/leases/${id}/toggle-active`, method: "POST" }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Lease" as const, id },
        { type: "Lease" as const, id: "LIST" },
        { type: "Payment" as const, id: "SUMMARY" },
        "Unit" as const,
        "Dashboard" as const,
        { type: "Audit" as const, id: "LIST" },
      ],
    }),
    deleteLease: b.mutation<void, number>({
      query: (id) => ({ url: `/leases/${id}`, method: "DELETE" }),
      invalidatesTags: (_res, _err, id) => [
        { type: "Lease", id },
        { type: "Lease", id: "LIST" },
        { type: "Payment", id: "SUMMARY" },
        "Unit",
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListLeasesQuery,
  useGetLeaseQuery,
  useCreateLeaseMutation,
  useUpdateLeaseMutation,
  useToggleLeaseActiveMutation,
  useDeleteLeaseMutation,
} = leasesApi;
