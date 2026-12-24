import type { AppDispatch } from "../app/store";
import { adminApi } from "../services/endpoints/adminApi";
import { dashboardApi } from "../services/endpoints/dashboardApi";
import { documentsApi } from "../services/endpoints/documentsApi";
import { invoicesApi } from "../services/endpoints/invoicesApi";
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
      void dispatch(dashboardApi.util.prefetch("getDashboardSummary", undefined, opts));
      break;
    case "/properties":
      void dispatch(
        propertiesApi.util.prefetch(
          "listProperties",
          { page: 1, pageSize: 20, sortBy: "createdAt", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/tenants":
      void dispatch(
        tenantsApi.util.prefetch(
          "listTenants",
          { page: 1, pageSize: 20, sortBy: "createdAt", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/units":
      void dispatch(
        unitsApi.util.prefetch(
          "listUnits",
          { page: 1, pageSize: 20, sortBy: "id", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/leases":
      void dispatch(
        leasesApi.util.prefetch(
          "listLeases",
          { page: 1, pageSize: 20, sortBy: "createdAtUtc", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/maintenance":
      void dispatch(
        maintenanceApi.util.prefetch(
          "listMaintenance",
          { page: 1, pageSize: 20, sortBy: "createdAtUtc", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/documents":
      void dispatch(
        documentsApi.util.prefetch(
          "listDocuments",
          { page: 1, pageSize: 20, sortBy: "createdAtUtc", sortDir: "desc" },
          opts,
        ),
      );
      break;
    case "/invitations":
      void dispatch(
        tenantInvitationsApi.util.prefetch(
          "listTenantInvitations",
          { page: 1, pageSize: 20 },
          opts,
        ),
      );
      break;
    case "/admin/audit":
      void dispatch(
        adminApi.util.prefetch(
          "listAudit",
          { page: 1, pageSize: 20, sortBy: "atUtc", sortDir: "desc" },
          opts,
        ),
      );
      break;
    default:
      break;
  }
}

export function prefetchPropertyDetail(dispatch: AppDispatch, id: number): void {
  void dispatch(
    propertiesApi.util.prefetch("getProperty", id, { ifOlderThan: PREFETCH_AGE_SECONDS }),
  );
}

export function prefetchLeaseDetail(dispatch: AppDispatch, id: number): void {
  const opts = { ifOlderThan: PREFETCH_AGE_SECONDS };
  void dispatch(leasesApi.util.prefetch("getLease", id, opts));
  void dispatch(invoicesApi.util.prefetch("getLeaseLedgerBalance", id, opts));
}

export function prefetchTenantDetail(dispatch: AppDispatch, id: number): void {
  void dispatch(tenantsApi.util.prefetch("getTenant", id, { ifOlderThan: PREFETCH_AGE_SECONDS }));
}
