import type { AppDispatch } from "../app/store";
import { adminApi } from "../services/endpoints/adminApi";
import { dashboardApi } from "../services/endpoints/dashboardApi";
import { documentsApi } from "../services/endpoints/documentsApi";
import { leasesApi } from "../services/endpoints/leasesApi";
import { maintenanceApi } from "../services/endpoints/maintenanceApi";
import { propertiesApi } from "../services/endpoints/propertiesApi";
import { tenantInvitationsApi } from "../services/endpoints/tenantInvitationsApi";
import { tenantsApi } from "../services/endpoints/tenantsApi";
import { unitsApi } from "../services/endpoints/unitsApi";

const PREFETCH_AGE_SECONDS = 30;

export function prefetchRoute(dispatch: AppDispatch, to: string): void {
  const opts = { ifOlderThan: PREFETCH_AGE_SECONDS };
  switch (to) {
    case "/":
      dispatch(dashboardApi.util.prefetch("getDashboardSummary", undefined, opts));
      break;
    case "/properties":
      dispatch(
        propertiesApi.util.prefetch(
          "listProperties",
          { page: 1, pageSize: 20, sortBy: "createdAt", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/tenants":
      dispatch(
        tenantsApi.util.prefetch(
          "listTenants",
          { page: 1, pageSize: 20, sortBy: "createdAt", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/units":
      dispatch(
        unitsApi.util.prefetch(
          "listUnits",
          { page: 1, pageSize: 20, sortBy: "unitNumber", sortDir: "asc" },
          opts,
        ),
      );
      break;
    case "/leases":
      dispatch(
        leasesApi.util.prefetch(
          "listLeases",
          { page: 1, pageSize: 20, sortBy: "createdAtUtc", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/maintenance":
      dispatch(
        maintenanceApi.util.prefetch(
          "listMaintenance",
          { page: 1, pageSize: 20, sortBy: "createdAtUtc", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/documents":
      dispatch(documentsApi.util.prefetch("listDocuments", { page: 1, pageSize: 20 }, opts));
      break;
    case "/invitations":
      dispatch(
        tenantInvitationsApi.util.prefetch(
          "listTenantInvitations",
          { page: 1, pageSize: 20 },
          opts,
        ),
      );
      break;
    case "/admin/audit":
      dispatch(adminApi.util.prefetch("listAudit", { page: 1, pageSize: 20 }, opts));
      break;
    default:
      break;
  }
}

export function prefetchPropertyDetail(dispatch: AppDispatch, id: number): void {
  dispatch(propertiesApi.util.prefetch("getProperty", id, { ifOlderThan: PREFETCH_AGE_SECONDS }));
}

export function prefetchTenantDetail(dispatch: AppDispatch, id: number): void {
  dispatch(tenantsApi.util.prefetch("getTenant", id, { ifOlderThan: PREFETCH_AGE_SECONDS }));
}
