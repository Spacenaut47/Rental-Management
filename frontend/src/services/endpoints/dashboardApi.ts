import { baseApi } from "../baseApi";

export interface DashboardSummary {
  properties: number;
  tenants: number;
  units: number;
  occupiedUnits: number;
  activeLeases: number;
  openMaintenance: number;
  totalPayments: number;
  monthlyRent: number;
}

export interface RevenuePoint {
  date: string;
  amount: number;
}

export interface StatusCount {
  status: string;
  count: number;
}

export interface DashboardAnalytics {
  days: number;
  collected: number;
  previousCollected: number;
  changePercent: number;
  occupancyRate: number;
  leasesExpiringSoon: number;
  revenueTrend: RevenuePoint[];
  maintenanceByStatus: StatusCount[];
}

export const dashboardApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getDashboardSummary: build.query<DashboardSummary, void>({
      query: () => ({ url: "/dashboard/summary" }),
      providesTags: ["Property", "Tenant", "Unit", "Lease", "Payment", "Maintenance"],
    }),
    getDashboardAnalytics: build.query<DashboardAnalytics, number>({
      query: (days) => ({ url: `/dashboard/analytics?days=${days}` }),
      providesTags: ["Property", "Lease", "Payment", "Maintenance"],
    }),
  }),
});

export const { useGetDashboardSummaryQuery, useGetDashboardAnalyticsQuery } = dashboardApi;
