import { baseApi } from "../baseApi";

export interface DashboardSummary {
  properties: number; tenants: number; units: number; occupiedUnits: number;
  activeLeases: number; openMaintenance: number; totalPayments: number; monthlyRent: number;
}
export const dashboardApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getDashboardSummary: build.query<DashboardSummary, void>({
      query: () => ({ url: "/dashboard/summary" }),
      providesTags: ["Property", "Tenant", "Unit", "Lease", "Payment", "Maintenance"],
    }),
  }),
});
export const { useGetDashboardSummaryQuery } = dashboardApi;
