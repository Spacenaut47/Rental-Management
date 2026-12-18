import { baseApi } from "../baseApi";

export interface DashboardLeaseAction {
  id: number;
  unitId: number;
  tenantId: number;
  startDateUtc: string;
  endDateUtc: string;
  monthlyRent: number;
  isActive: boolean;
  storedIsActive: boolean;
}

export interface DashboardMaintenanceAction {
  id: number;
  title: string;
  priority: number;
  status: number;
  createdAtUtc: string;
}

export interface DashboardSummary {
  properties: number;
  tenants: number;
  units: number;
  occupiedUnits: number;
  activeLeases: number;
  openMaintenance: number;
  totalPayments: number;
  monthlyRent: number;
  actionLeases?: DashboardLeaseAction[];
  actionMaintenance?: DashboardMaintenanceAction[];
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
      providesTags: ["Dashboard"],
    }),
    getDashboardAnalytics: build.query<DashboardAnalytics, number>({
      query: (days) => ({ url: `/dashboard/analytics?days=${days}` }),
      providesTags: ["Dashboard"],
    }),
  }),
});

export const { useGetDashboardSummaryQuery, useGetDashboardAnalyticsQuery } = dashboardApi;
