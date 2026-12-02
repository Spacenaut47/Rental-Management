import { baseApi } from "../baseApi";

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

export const tenantPortalApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getTenantProfile: build.query<TenantProfile, void>({
      query: () => ({ url: "/tenant-portal/profile" }),
      providesTags: [{ type: "Tenant", id: "PORTAL" }],
    }),
    updateTenantProfile: build.mutation<TenantProfile, { phone?: string | null }>({
      query: (body) => ({ url: "/tenant-portal/profile", method: "PUT", body }),
      invalidatesTags: [{ type: "Tenant", id: "PORTAL" }],
    }),
    getTenantLeases: build.query<TenantLease[], void>({
      query: () => ({ url: "/tenant-portal/leases" }),
      providesTags: [{ type: "Lease", id: "PORTAL" }],
    }),
    getTenantPayments: build.query<TenantPayment[], void>({
      query: () => ({ url: "/tenant-portal/payments" }),
      providesTags: [{ type: "Payment", id: "PORTAL" }],
    }),
    getTenantRentSummary: build.query<TenantRentSummary[], void>({
      query: () => ({ url: "/tenant-portal/rent-summary" }),
      providesTags: [{ type: "Payment", id: "RENT" }],
    }),
    getTenantMaintenance: build.query<TenantMaintenance[], void>({
      query: () => ({ url: "/tenant-portal/maintenance" }),
      providesTags: [{ type: "Maintenance", id: "PORTAL" }],
    }),
    createTenantMaintenance: build.mutation<TenantMaintenance, TenantMaintenanceCreate>({
      query: (body) => ({ url: "/tenant-portal/maintenance", method: "POST", body }),
      invalidatesTags: [{ type: "Maintenance", id: "PORTAL" }],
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
} = tenantPortalApi;
