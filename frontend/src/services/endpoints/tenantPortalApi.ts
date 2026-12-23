import { baseApi } from "../baseApi";
import type { LeaseAgreement } from "./documentsApi";
import type { LeaseTenant } from "./leasesApi";
import { queryString, type ListParams, type PagedResult } from "../../types/paging";

export interface TenantProfile {
  tenantId: number;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  accountEmail: string;
  username: string;
}

export interface TenantLease {
  id: number;
  unitId: number;
  unitNumber: string;
  propertyId: number;
  propertyName: string;
  startDateUtc: string;
  endDateUtc: string;
  monthlyRent: number;
  securityDeposit: number;
  isActive: boolean;
  role?: number;
  tenants?: LeaseTenant[];
}

export interface TenantPayment {
  id: number;
  leaseId: number;
  unitNumber: string;
  paidOnUtc: string;
  amount: number;
  method: number;
  reference?: string | null;
  notes?: string | null;
}

export interface TenantRentCharge {
  invoiceId?: number | null;
  type?: number | null;
  description?: string | null;
  periodStartUtc: string;
  dueDateUtc: string;
  amount: number;
  paid: number;
  remaining: number;
}

export interface TenantRentSummary {
  leaseId: number;
  unitNumber: string;
  monthlyRent: number;
  asOfUtc: string;
  totalCharged: number;
  totalPaid: number;
  balanceDue: number;
  creditBalance: number;
  isComplete: boolean;
  incompleteReason?: string | null;
  charges: TenantRentCharge[];
}

export interface TenantMaintenance {
  id: number;
  propertyId: number;
  propertyName: string;
  unitId?: number | null;
  unitNumber?: string | null;
  title: string;
  description?: string | null;
  priority: number;
  status: number;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
}

export type TenantMaintenanceCreate = {
  unitId: number;
  title: string;
  description?: string;
};

export interface TenantMaintenanceAttachment {
  id: number;
  maintenanceRequestId: number;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy?: string | null;
  createdAtUtc: string;
}

export const tenantPortalApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getTenantProfile: build.query<TenantProfile, void>({
      query: () => ({ url: "/tenant-portal/profile" }),
      providesTags: [{ type: "Tenant", id: "PORTAL" }],
    }),
    updateTenantProfile: build.mutation<TenantProfile, { phone?: string | null }>({
      query: (body) => ({ url: "/tenant-portal/profile", method: "PUT", body }),
      invalidatesTags: [
        { type: "Tenant", id: "PORTAL" },
        { type: "Audit", id: "LIST" },
      ],
    }),
    getTenantLeases: build.query<TenantLease[], void>({
      query: () => ({ url: "/tenant-portal/leases" }),
      providesTags: [{ type: "Lease", id: "PORTAL" }],
    }),
    getTenantPayments: build.query<PagedResult<TenantPayment>, ListParams | void>({
      query: (params) => ({
        url: `/tenant-portal/payments${queryString({ ...(params || {}) })}`,
      }),
      providesTags: [{ type: "Payment", id: "PORTAL" }],
    }),
    getTenantRentSummary: build.query<TenantRentSummary[], void>({
      query: () => ({ url: "/tenant-portal/rent-summary" }),
      providesTags: [{ type: "Payment", id: "RENT" }],
    }),
    getTenantMaintenance: build.query<PagedResult<TenantMaintenance>, ListParams | void>({
      query: (params) => ({
        url: `/tenant-portal/maintenance${queryString({ ...(params || {}) })}`,
      }),
      providesTags: [{ type: "Maintenance", id: "PORTAL" }],
    }),
    createTenantMaintenance: build.mutation<TenantMaintenance, TenantMaintenanceCreate>({
      query: (body) => ({ url: "/tenant-portal/maintenance", method: "POST", body }),
      invalidatesTags: [
        { type: "Maintenance", id: "PORTAL" },
        { type: "Maintenance", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    listTenantMaintenanceAttachments: build.query<TenantMaintenanceAttachment[], number>({
      query: (id) => ({ url: `/tenant-portal/maintenance/${id}/attachments` }),
      providesTags: (_r, _e, id) => [{ type: "Maintenance", id: `PORTAL-ATTACHMENTS-${id}` }],
    }),
    uploadTenantMaintenanceAttachment: build.mutation<
      TenantMaintenanceAttachment,
      { id: number; file: File }
    >({
      query: ({ id, file }) => {
        const body = new FormData();
        body.append("file", file);
        return { url: `/tenant-portal/maintenance/${id}/attachments`, method: "POST", body };
      },
      invalidatesTags: (_r, _e, { id }) => [
        { type: "Maintenance", id: `PORTAL-ATTACHMENTS-${id}` },
        { type: "Audit", id: "LIST" },
      ],
    }),
    deleteTenantMaintenanceAttachment: build.mutation<void, { id: number; attachmentId: number }>({
      query: ({ id, attachmentId }) => ({
        url: `/tenant-portal/maintenance/${id}/attachments/${attachmentId}`,
        method: "DELETE",
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: "Maintenance", id: `PORTAL-ATTACHMENTS-${id}` },
        { type: "Audit", id: "LIST" },
      ],
    }),
    getTenantAgreements: build.query<
      PagedResult<LeaseAgreement>,
      (ListParams & { status?: string }) | void
    >({
      query: (params) => ({
        url: `/tenant-portal/agreements${queryString({ ...(params || {}) })}`,
      }),
      providesTags: [{ type: "Document" as const, id: "PORTAL" }],
    }),
    signTenantAgreement: build.mutation<
      LeaseAgreement,
      { id: number; signerName: string; consent: boolean }
    >({
      query: ({ id, signerName, consent }) => ({
        url: `/tenant-portal/agreements/${id}/sign`,
        method: "POST",
        body: { signerName, consent },
      }),
      invalidatesTags: (_result, _error, arg) => [
        { type: "Document" as const, id: arg.id },
        { type: "Document" as const, id: "LIST" },
        { type: "Document" as const, id: "PORTAL" },
        { type: "Audit" as const, id: "LIST" },
      ],
    }),
  }),
});

export const {
  useGetTenantProfileQuery,
  useUpdateTenantProfileMutation,
  useGetTenantLeasesQuery,
  useGetTenantPaymentsQuery,
  useGetTenantRentSummaryQuery,
  useGetTenantMaintenanceQuery,
  useCreateTenantMaintenanceMutation,
  useListTenantMaintenanceAttachmentsQuery,
  useUploadTenantMaintenanceAttachmentMutation,
  useDeleteTenantMaintenanceAttachmentMutation,
  useGetTenantAgreementsQuery,
  useSignTenantAgreementMutation,
} = tenantPortalApi;
