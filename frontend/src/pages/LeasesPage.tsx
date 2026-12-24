import { useState } from "react";
import HubLink from "../components/hub/HubLink";
import {
  leasesApi,
  useListLeasesQuery,
  useGetLeaseQuery,
  useCreateLeaseMutation,
  useUpdateLeaseMutation,
  useToggleLeaseActiveMutation,
  useDeleteLeaseMutation,
} from "../services/endpoints/leasesApi";
import type { Lease, LeaseCreate } from "../services/endpoints/leasesApi";
import { useListUnitsQuery } from "../services/endpoints/unitsApi";
import { useListTenantsQuery } from "../services/endpoints/tenantsApi";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar, { FilterSelect, type ActiveFilterChip } from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import LeaseRenewalDrawer from "../components/leases/LeaseRenewalDrawer";
import { buildLeaseBody, createEmptyLeaseForm } from "../components/leases/leaseForm";
import { LeaseFields } from "../components/leases/LeaseFields";
import PageToolbar from "../components/ui/PageToolbar";
import PaginationControls from "./PaginationControls";
import RoleGate from "../features/auth/RoleGate";
import { Badge } from "../components/ui/badge";
import { leaseTenantRoleLabel } from "../lib/labels";
import { formatCurrency } from "../lib/currency";
import { getErrorMessage } from "../lib/errors";
import { runBulkDelete } from "../lib/bulk";
import { useDismissedIds } from "../hooks/useDismissedIds";
import useDownloadCsv from "../hooks/useDownloadCsv";
import { useEditParam } from "../hooks/useEditParam";
import { useDeepLinkEditor } from "../hooks/useDeepLinkEditor";
import useListState from "../hooks/useListState";
import { useSelection } from "../hooks/useSelection";

/**
 * Badge derives from the persisted flag plus the date window, so toggling a
 * future or expired lease visibly changes the badge on every toggle instead
 * of staying "Inactive" while the button flips.
 */
function flipStoredActive(lease: Lease): void {
  lease.storedIsActive = !lease.storedIsActive;
  const now = Date.now();
  lease.isActive =
    lease.storedIsActive &&
    new Date(lease.startDateUtc).getTime() <= now &&
    now < new Date(lease.endDateUtc).getTime();
}

function leaseStatusBadge(lease: Lease): { label: string; variant: "success" | "secondary" } {
  if (!lease.storedIsActive) return { label: "Inactive", variant: "secondary" };
  const now = Date.now();
  if (now < new Date(lease.startDateUtc).getTime())
    return { label: "Scheduled", variant: "secondary" };
  if (now >= new Date(lease.endDateUtc).getTime())
    return { label: "Expired", variant: "secondary" };
  return { label: "Active", variant: "success" };
}

function toDateInput(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : "";
}

function getLeaseTimeline(lease: Lease) {
  const startMs = new Date(lease.startDateUtc).getTime();
  const endMs = new Date(lease.endDateUtc).getTime();
  const nowMs = Date.now();
  const totalMs = Math.max(1, endMs - startMs);
  const progressPct = Math.max(0, Math.min(100, Math.round(((nowMs - startMs) / totalMs) * 100)));
  const daysRemaining = Math.ceil((endMs - nowMs) / (24 * 3600 * 1000));
  const currentlyActive = lease.storedIsActive && startMs <= nowMs && nowMs < endMs;
  const isExpiringSoon = currentlyActive && daysRemaining >= 0 && daysRemaining <= 30;
  return { progressPct, daysRemaining, isExpiringSoon };
}

type LeaseFilterFields = { unitId?: number; tenantId?: number; active?: boolean };

const defaultSort = { sortBy: "createdAtUtc", sortDir: "desc" } as const;
const pageSize = 20;
const defaultEntityFilters: LeaseFilterFields = {
  unitId: undefined,
  tenantId: undefined,
  active: undefined,
};

export default function LeasesPage() {
  const dispatch = useAppDispatch();
  const role = useAppSelector((state) => state.auth.user?.role);
  const canDelete = role === "Admin";
  const canManage = role === "Admin" || role === "Manager";
  const {
    page,
    search,
    sortBy,
    sortDir,
    filters,
    setPage,
    applyFilters,
    clearFilters,
    listParams,
  } = useListState<LeaseFilterFields>({ pageSize, ...defaultSort, filters: defaultEntityFilters });
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Lease | "new" | null>(null);
  const [renewing, setRenewing] = useState<Lease | null>(null);
  const [form, setForm] = useState<LeaseCreate>(createEmptyLeaseForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError, refetch } = useListLeasesQuery(listParams);
  const { data: unitsData } = useListUnitsQuery({ pageSize: 200 });
  const { data: tenantsData } = useListTenantsQuery({ pageSize: 200 });
  const { editId, clearEditParam } = useEditParam();
  const { data: deepLinkLease } = useGetLeaseQuery(editId ?? 0, {
    skip: editId === null || !canManage,
  });
  const [createLease, { isLoading: creating }] = useCreateLeaseMutation();
  const [updateLease, { isLoading: updating }] = useUpdateLeaseMutation();
  const [toggleLeaseActive] = useToggleLeaseActiveMutation();
  const [deleteLease] = useDeleteLeaseMutation();
  const { dismiss, isDismissed } = useDismissedIds();
  const { selected, toggle, selectAll, clear } = useSelection(JSON.stringify(listParams));
  const downloadCsv = useDownloadCsv();

  const units = unitsData?.items ?? [];
  const tenants = tenantsData?.items ?? [];
  const leases = (data?.items ?? []).filter((lease) => !isDismissed(lease.id));

  const clearAll = () => {
    clearFilters();
  };

  const openCreate = () => {
    setForm({
      ...createEmptyLeaseForm(),
      unitId: units[0]?.id ?? 0,
      tenantId: tenants[0]?.id ?? 0,
    });
    setError("");
    setEditing("new");
  };

  const openEdit = (lease: Lease) => {
    if (!canManage) return;
    setForm({
      unitId: lease.unitId,
      tenantId: lease.tenantId,
      tenants: lease.tenants?.map((t) => ({ tenantId: t.tenantId, role: t.role })),
      startDateUtc: toDateInput(lease.startDateUtc),
      endDateUtc: toDateInput(lease.endDateUtc),
      monthlyRent: lease.monthlyRent,
      securityDeposit: lease.securityDeposit,
    });
    setError("");
    setEditing(lease);
  };

  const closeEditor = () => {
    setEditing(null);
    setError("");
    clearEditParam();
  };

  useDeepLinkEditor(editId, deepLinkLease, openEdit);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const built = buildLeaseBody(form, units, tenants);
    if ("error" in built) {
      setError(built.error);
      return;
    }
    const body = built.body;
    setError("");
    try {
      if (editing === "new") {
        await createLease(body).unwrap();
        dispatch(toastAdded("Lease created", "success"));
      } else if (editing) {
        await updateLease({
          id: editing.id,
          body: {
            ...body,
            isActive: editing.storedIsActive,
            concurrencyStamp: editing.concurrencyStamp,
          },
        }).unwrap();
        dispatch(toastAdded("Lease saved", "success"));
      }
      closeEditor();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save lease."));
    }
  };

  const toggleActive = async (lease: Lease) => {
    // Optimistic: flip the cached lease immediately (badge and button both
    // derive from storedIsActive), then roll back if the server rejects.
    // The mutation's tag invalidation refetches the authoritative value.
    const patches = [
      dispatch(
        leasesApi.util.updateQueryData("listLeases", listParams, (draft) => {
          const cached = draft.items.find((item) => item.id === lease.id);
          if (cached) flipStoredActive(cached);
        }),
      ),
      dispatch(
        leasesApi.util.updateQueryData("getLease", lease.id, (draft) => {
          flipStoredActive(draft);
        }),
      ),
    ];
    try {
      const updated = await toggleLeaseActive(lease.id).unwrap();
      dispatch(
        toastAdded(updated.storedIsActive ? "Lease activated" : "Lease deactivated", "success"),
      );
    } catch (err) {
      patches.forEach((patch) => patch.undo());
      dispatch(toastAdded(getErrorMessage(err, "Failed to update lease."), "error"));
    }
  };

  const confirmDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      if (target.kind === "single") {
        await deleteLease(target.id).unwrap();
        dismiss(target.id);
        dispatch(toastAdded("Lease deleted", "success"));
        return;
      }

      const outcome = await runBulkDelete(
        target.ids,
        (id) => deleteLease(id).unwrap(),
        "lease",
        "leases",
      );
      outcome.succeeded.forEach(dismiss);
      clear();
      dispatch(toastAdded(outcome.message, outcome.severity));
    } catch (err) {
      dispatch(
        toastAdded(
          getErrorMessage(
            err,
            target.kind === "single" ? "Failed to delete lease." : "Failed to delete leases.",
          ),
          "error",
        ),
      );
    }
  };

  const exportCsv = () => {
    void downloadCsv("leases", { ...listParams }, "leases").catch((err) => {
      dispatch(toastAdded(getErrorMessage(err, "Failed to export leases CSV."), "error"));
    });
  };

  const tenantName = (tenantId: number) => {
    const tenant = tenants.find((item) => item.id === tenantId);
    return tenant ? `${tenant.firstName} ${tenant.lastName}` : `#${tenantId}`;
  };

  const unitLabel = (unitId: number) => {
    const unit = units.find((item) => item.id === unitId);
    return unit ? `#${unitId} — ${unit.unitNumber}` : `#${unitId}`;
  };

  const activeFilters: ActiveFilterChip[] = [];
  if (filters.unitId !== undefined) {
    activeFilters.push({
      key: "unitId",
      label: "Unit",
      value: unitLabel(filters.unitId),
      onRemove: () => applyFilters({ filters: { unitId: undefined } }),
    });
  }
  if (filters.tenantId !== undefined) {
    activeFilters.push({
      key: "tenantId",
      label: "Tenant",
      value: tenantName(filters.tenantId),
      onRemove: () => applyFilters({ filters: { tenantId: undefined } }),
    });
  }
  if (filters.active !== undefined) {
    activeFilters.push({
      key: "active",
      label: "Status",
      value: filters.active ? "Active" : "Inactive",
      onRemove: () => applyFilters({ filters: { active: undefined } }),
    });
  }

  const allSelected = leases.length > 0 && leases.every((lease) => selected.has(lease.id));
  const pendingCount =
    pendingDelete?.kind === "bulk" ? pendingDelete.ids.length : pendingDelete ? 1 : 0;
  const pendingLabel = pendingCount === 1 ? "lease" : "leases";

  const columns: DataTableColumn<Lease>[] = [
    {
      id: "lease",
      header: "Lease",
      cell: (lease) => {
        const unit = units.find((item) => item.id === lease.unitId);
        const tenant = tenants.find((item) => item.id === lease.tenantId);
        const propertyId = unit?.propertyId ?? lease.propertyId;
        const displayTenantName = tenant
          ? `${tenant.firstName} ${tenant.lastName}`
          : (lease.tenantName ?? tenantName(lease.tenantId));
        return (
          <div className="min-w-0">
            <p className="font-medium text-ink">
              {lease.code ? (
                <span className="mr-1.5 font-mono text-xs text-muted">{lease.code}</span>
              ) : null}
              <HubLink
                entity="lease"
                id={lease.id}
                className="rounded-sm font-medium text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
              >
                Lease #{lease.id}
              </HubLink>{" "}
              —{" "}
              {propertyId != null ? (
                <HubLink
                  entity="property"
                  id={propertyId}
                  className="rounded-sm text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                >
                  Unit #{lease.unitId}
                </HubLink>
              ) : (
                `Unit #${lease.unitId}`
              )}{" "}
              • Tenant{" "}
              {tenant || lease.tenantName ? (
                <HubLink
                  entity="tenant"
                  id={lease.tenantId}
                  className="rounded-sm text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                >
                  {displayTenantName}
                </HubLink>
              ) : (
                displayTenantName
              )}
            </p>
            {(lease.tenants?.length ?? 0) > 1 ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {lease
                  .tenants!.filter((t) => t.tenantId !== lease.tenantId)
                  .map((t) => (
                    <Badge key={t.tenantId} variant="secondary" className="text-[11px]">
                      {t.tenantName ?? `Tenant #${t.tenantId}`} ({leaseTenantRoleLabel(t.role)})
                    </Badge>
                  ))}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "startDateUtc",
      header: "Start date",
      sortable: true,
      sortKey: "startDateUtc",
      hideOnMobile: true,
      cell: (lease) => new Date(lease.startDateUtc).toLocaleDateString(),
    },
    {
      id: "endDateUtc",
      header: "End date",
      sortable: true,
      sortKey: "endDateUtc",
      hideOnMobile: true,
      cell: (lease) => new Date(lease.endDateUtc).toLocaleDateString(),
    },
    {
      id: "monthlyRent",
      header: "Rent",
      sortable: true,
      sortKey: "monthlyRent",
      align: "right",
      cell: (lease) => formatCurrency(lease.monthlyRent),
    },
    {
      id: "securityDeposit",
      header: "Deposit",
      hideOnMobile: true,
      align: "right",
      cell: (lease) => formatCurrency(lease.securityDeposit),
    },
    {
      id: "status",
      header: "Term & Status",
      cell: (lease) => {
        const status = leaseStatusBadge(lease);
        const { progressPct, daysRemaining, isExpiringSoon } = getLeaseTimeline(lease);
        return (
          <div className="min-w-36 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={status.variant}>{status.label}</Badge>
              {isExpiringSoon ? (
                <Badge variant="warning">Expiring in {daysRemaining}d</Badge>
              ) : null}
            </div>
            <div
              role="progressbar"
              aria-label={`Lease ${lease.id} term progress`}
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
            >
              <div
                className="h-full rounded-full bg-brand transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      id: "createdAtUtc",
      header: "Created",
      sortable: true,
      sortKey: "createdAtUtc",
      hideOnMobile: true,
      cell: (lease) => new Date(lease.createdAtUtc).toLocaleDateString(),
    },
    ...(canManage
      ? [
          {
            id: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (lease: Lease) => (
              <div className="flex flex-wrap justify-end gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Renew lease ${lease.id}`}
                  className="text-brand-dark hover:bg-brand-soft"
                  onClick={() => setRenewing(lease)}
                >
                  Renew Lease
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit lease ${lease.id}`}
                  onClick={() => openEdit(lease)}
                >
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`${lease.storedIsActive ? "Deactivate" : "Activate"} lease ${lease.id}`}
                  className="text-brand-dark hover:bg-brand-soft"
                  onClick={() => void toggleActive(lease)}
                >
                  {lease.storedIsActive ? "Deactivate" : "Activate"}
                </Button>
                <RoleGate allow={["Admin"]}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete lease ${lease.id}`}
                    className="text-danger hover:bg-danger-soft"
                    onClick={() => setPendingDelete({ kind: "single", id: lease.id })}
                  >
                    Delete
                  </Button>
                </RoleGate>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Leases"
        addLabel={canManage ? "Lease" : undefined}
        onAdd={canManage ? openCreate : undefined}
        actions={
          <Button
            type="button"
            variant="secondary"
            aria-label="Export leases CSV"
            onClick={exportCsv}
          >
            Export leases CSV
          </Button>
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Tenant name, email or unit"
        activeFilters={activeFilters}
        onClearAll={clearAll}
      >
        <FilterSelect
          label="Unit"
          value={filters.unitId !== undefined ? String(filters.unitId) : "all"}
          onValueChange={(value) =>
            applyFilters({
              filters: { unitId: value === "all" ? undefined : Number(value) },
            })
          }
          options={units.map((unit) => ({
            value: String(unit.id),
            label: `#${unit.id} — ${unit.unitNumber}`,
          }))}
          allLabel="All units"
        />
        <FilterSelect
          label="Tenant"
          value={filters.tenantId !== undefined ? String(filters.tenantId) : "all"}
          onValueChange={(value) =>
            applyFilters({
              filters: { tenantId: value === "all" ? undefined : Number(value) },
            })
          }
          options={tenants.map((tenant) => ({
            value: String(tenant.id),
            label: `${tenant.firstName} ${tenant.lastName}`,
          }))}
          allLabel="All tenants"
        />
        <FilterSelect
          label="Status"
          value={filters.active === undefined ? "all" : String(filters.active)}
          onValueChange={(value) =>
            applyFilters({
              filters: { active: value === "all" ? undefined : value === "true" },
            })
          }
          options={[
            { value: "true", label: "Active" },
            { value: "false", label: "Inactive" },
          ]}
          allLabel="Any status"
        />
      </FilterBar>

      {canDelete ? (
        <BulkActionBar
          selectedCount={selected.size}
          allSelected={allSelected}
          onToggleAll={() => (allSelected ? clear() : selectAll(leases.map((lease) => lease.id)))}
          onClear={clear}
          onDelete={() => setPendingDelete({ kind: "bulk", ids: Array.from(selected) })}
        />
      ) : null}

      <DataTable
        title="Leases List"
        tableLabel="Leases"
        columns={columns}
        data={leases}
        sort={{ sortBy, sortDir }}
        onSortChange={(next) => applyFilters(next)}
        selection={
          canDelete
            ? {
                selected,
                onToggle: toggle,
                getRowLabel: (lease) => `Select lease ${lease.id}`,
              }
            : undefined
        }
        isLoading={isLoading}
        isError={isError}
        errorMessage="Failed to load leases."
        onRetry={() => void refetch()}
        emptyTitle="No leases found"
        emptyDescription={
          search || activeFilters.length > 0
            ? "Try different filters or clear them to see every lease."
            : "Add a lease to get started."
        }
        emptyActionLabel={canManage ? "Add your first lease" : undefined}
        onEmptyAction={canManage ? openCreate : undefined}
      />

      <PaginationControls
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingLabel}`}
        message={`${pendingCount} ${pendingLabel} will be permanently removed. This action cannot be undone.`}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <RoleGate allow={["Admin", "Manager"]}>
        <LeaseRenewalDrawer
          open={renewing !== null}
          lease={renewing}
          onClose={() => setRenewing(null)}
        />
      </RoleGate>

      <RoleGate allow={["Admin", "Manager"]}>
        <FormSheet
          open={editing !== null}
          title={editing === "new" ? "Create lease" : "Edit lease"}
          description="Lease details"
          onClose={closeEditor}
          wide
        >
          <form onSubmit={submit}>
            <LeaseFields form={form} setForm={setForm} units={units} tenants={tenants} />
            {error && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeEditor}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={creating || updating}
                aria-label={editing === "new" ? "Create Lease" : "Save Lease"}
              >
                {creating || updating
                  ? "Saving..."
                  : editing === "new"
                    ? "Create Lease"
                    : "Save Changes"}
              </Button>
            </div>
          </form>
        </FormSheet>
      </RoleGate>
    </div>
  );
}
