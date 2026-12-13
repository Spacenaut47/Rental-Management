import { useState } from "react";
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
import RowEditButton from "../components/ui/RowEditButton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import PaginationControls from "./PaginationControls";
import SortFields from "../components/ui/SortFields";
import RoleGate from "../features/auth/RoleGate";
import { formatCurrency } from "../lib/currency";
import { getErrorMessage } from "../lib/errors";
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

function leaseStatusBadge(lease: Lease): { label: string; className: string } {
  if (!lease.storedIsActive) return { label: "Inactive", className: "status-inactive" };
  const now = Date.now();
  if (now < new Date(lease.startDateUtc).getTime())
    return { label: "Scheduled", className: "status-inactive" };
  if (now >= new Date(lease.endDateUtc).getTime())
    return { label: "Expired", className: "status-inactive" };
  return { label: "Active", className: "status-active" };
}

const emptyForm: LeaseCreate = {
  unitId: 0,
  tenantId: 0,
  startDateUtc: new Date().toISOString(),
  endDateUtc: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
  monthlyRent: 1200,
  securityDeposit: 1200,
};

type LeaseFilterFields = { unitId?: number; tenantId?: number; active?: boolean };
type LeaseDraft = LeaseFilterFields & {
  search: string;
  sortBy: string;
  sortDir: "asc" | "desc";
};

const sortOptions = [
  { value: "createdAtUtc", label: "Created" },
  { value: "startDateUtc", label: "Start date" },
  { value: "endDateUtc", label: "End date" },
  { value: "monthlyRent", label: "Monthly rent" },
] as const;

const defaultSort = { sortBy: "createdAtUtc", sortDir: "desc" } as const;
const pageSize = 20;
const defaultEntityFilters: LeaseFilterFields = {};
const defaultDraft: LeaseDraft = { search: "", ...defaultSort };

function LeaseFields({
  form,
  setForm,
  units,
  tenants,
}: {
  form: LeaseCreate;
  setForm: (next: LeaseCreate) => void;
  units: Array<{ id: number; unitNumber: string; propertyId: number }>;
  tenants: Array<{ id: number; firstName: string; lastName: string }>;
}) {
  const update = <K extends keyof LeaseCreate>(key: K, value: LeaseCreate[K]) =>
    setForm({ ...form, [key]: value });

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 rounded-md border border-line bg-surface-muted p-3 text-sm">
        <div className="field">
          <label htmlFor="lease-unit-select" className="mb-1 font-medium">
            Unit
          </label>
          <select
            id="lease-unit-select"
            className="w-full field-input"
            value={form.unitId || units[0]?.id || 0}
            onChange={(e) => update("unitId", Number(e.target.value))}
          >
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                Unit #{unit.id} — {unit.unitNumber} (Property #{unit.propertyId})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="lease-tenant-select" className="mb-1 font-medium">
            Tenant
          </label>
          <select
            id="lease-tenant-select"
            className="w-full field-input"
            value={form.tenantId || tenants[0]?.id || 0}
            onChange={(e) => update("tenantId", Number(e.target.value))}
          >
            {tenants.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                Tenant #{tenant.id} — {tenant.firstName} {tenant.lastName}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <label htmlFor="lease-start" className="field-label">
            Start (ISO)
          </label>
          <input
            id="lease-start"
            className="field-input"
            placeholder="YYYY-MM-DDTHH:mm:ssZ"
            value={form.startDateUtc}
            onChange={(e) => update("startDateUtc", e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="lease-end" className="field-label">
            End (ISO)
          </label>
          <input
            id="lease-end"
            className="field-input"
            placeholder="YYYY-MM-DDTHH:mm:ssZ"
            value={form.endDateUtc}
            onChange={(e) => update("endDateUtc", e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="lease-rent" className="field-label">
            Monthly Rent (USD)
          </label>
          <input
            id="lease-rent"
            className="field-input"
            type="number"
            min={0}
            step="0.01"
            value={form.monthlyRent}
            onChange={(e) => update("monthlyRent", Number(e.target.value))}
          />
        </div>
        <div className="field">
          <label htmlFor="lease-deposit" className="field-label">
            Security Deposit (USD)
          </label>
          <input
            id="lease-deposit"
            className="field-input"
            type="number"
            min={0}
            step="0.01"
            value={form.securityDeposit}
            onChange={(e) => update("securityDeposit", Number(e.target.value))}
          />
        </div>
      </div>
    </>
  );
}

export default function LeasesPage() {
  const dispatch = useAppDispatch();
  const canDelete = useAppSelector((state) => state.auth.user?.role === "Admin");
  const canToggle = useAppSelector((state) =>
    ["Admin", "Manager"].includes(state.auth.user?.role ?? ""),
  );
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
  const [draft, setDraft] = useState<LeaseDraft>({
    ...defaultDraft,
    search,
    sortBy,
    sortDir,
    unitId: filters.unitId,
    tenantId: filters.tenantId,
    active: filters.active,
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Lease | "new" | null>(null);
  const [form, setForm] = useState<LeaseCreate>(emptyForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError } = useListLeasesQuery(listParams);
  const { data: unitsData } = useListUnitsQuery({ pageSize: 200 });
  const { data: tenantsData } = useListTenantsQuery({ pageSize: 200 });
  const { editId, clearEditParam } = useEditParam();
  const { data: deepLinkLease } = useGetLeaseQuery(editId ?? 0, { skip: editId === null });
  const [createLease, { isLoading: creating }] = useCreateLeaseMutation();
  const [updateLease, { isLoading: updating }] = useUpdateLeaseMutation();
  const [toggleLeaseActive] = useToggleLeaseActiveMutation();
  const [deleteLease] = useDeleteLeaseMutation();
  const { dismiss, isDismissed } = useDismissedIds();
  const { selected, toggle, selectAll, clear } = useSelection();
  const downloadCsv = useDownloadCsv();

  const units = unitsData?.items ?? [];
  const tenants = tenantsData?.items ?? [];
  const leases = (data?.items ?? []).filter((lease) => !isDismissed(lease.id));

  const updateDraft = (patch: Partial<LeaseDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const openFilter = () => {
    setDraft({
      search,
      sortBy,
      sortDir,
      unitId: filters.unitId,
      tenantId: filters.tenantId,
      active: filters.active,
    });
    setFilterOpen(true);
  };

  const applyFilter = () => {
    applyFilters({
      search: draft.search.trim(),
      sortBy: draft.sortBy,
      sortDir: draft.sortDir,
      filters: { unitId: draft.unitId, tenantId: draft.tenantId, active: draft.active },
    });
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraft(defaultDraft);
    clearFilters();
    setFilterOpen(false);
  };

  const openCreate = () => {
    setForm({ ...emptyForm, unitId: units[0]?.id ?? 0, tenantId: tenants[0]?.id ?? 0 });
    setError("");
    setEditing("new");
  };

  const openEdit = (lease: Lease) => {
    setForm({
      unitId: lease.unitId,
      tenantId: lease.tenantId,
      startDateUtc: lease.startDateUtc,
      endDateUtc: lease.endDateUtc,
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
    const body = {
      ...form,
      unitId: form.unitId || units[0]?.id || 0,
      tenantId: form.tenantId || tenants[0]?.id || 0,
    };
    if (!body.unitId || !body.tenantId) {
      setError("Create a unit and a tenant before adding a lease.");
      return;
    }
    setError("");
    try {
      if (editing === "new") {
        await createLease(body).unwrap();
        dispatch(toastAdded("Lease created", "success"));
      } else if (editing) {
        await updateLease({
          id: editing.id,
          body: { ...body, isActive: editing.storedIsActive },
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
        toastAdded(updated.storedIsActive ? "lease activated" : "lease deactivated", "success"),
      );
    } catch (err) {
      patches.forEach((patch) => patch.undo());
      dispatch(toastAdded(getErrorMessage(err, "Failed to update lease."), "error"));
    }
  };

  const confirmDelete = async () => {
    const id = confirmId;
    setConfirmId(null);
    if (id === null) return;
    try {
      await deleteLease(id).unwrap();
      dismiss(id);
      dispatch(toastAdded("Lease deleted", "success"));
    } catch (err) {
      dispatch(toastAdded(getErrorMessage(err, "Failed to delete lease."), "error"));
    }
  };

  const deleteSelected = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    clear();
    try {
      await Promise.all(ids.map((id) => deleteLease(id).unwrap()));
      ids.forEach(dismiss);
      dispatch(
        toastAdded(`${ids.length} ${ids.length === 1 ? "lease" : "leases"} deleted`, "success"),
      );
    } catch (err) {
      dispatch(toastAdded(getErrorMessage(err, "Failed to delete leases."), "error"));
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

  const allSelected = leases.length > 0 && leases.every((lease) => selected.has(lease.id));

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Leases"
        filterLabel="Filter leases"
        onFilter={openFilter}
        addLabel="Lease"
        onAdd={openCreate}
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

      <BulkActionBar
        selectedCount={selected.size}
        allSelected={allSelected}
        onToggleAll={() => (allSelected ? clear() : selectAll(leases.map((lease) => lease.id)))}
        onClear={clear}
        onDelete={canDelete ? deleteSelected : undefined}
      />

      <div className="panel">
        <h2 className="panel-title">
          <span>Leases List</span>
          <span aria-hidden="true" className="sort-hint text-muted">
            Newest first
          </span>
        </h2>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load leases.</p>
        ) : (
          <ul className="list">
            {leases.map((lease) => {
              const status = leaseStatusBadge(lease);
              return (
                <li key={lease.id} className="list-row">
                  <input
                    type="checkbox"
                    aria-label={`Select lease ${lease.id}`}
                    checked={selected.has(lease.id)}
                    onChange={() => toggle(lease.id)}
                    className="shrink-0"
                  />
                  <RowEditButton label={`Edit lease ${lease.id}`} onClick={() => openEdit(lease)}>
                    <span className="row-title block">
                      Lease #{lease.id} — Unit #{lease.unitId} • Tenant {tenantName(lease.tenantId)}
                    </span>
                    <span className="row-meta block">
                      {new Date(lease.startDateUtc).toLocaleDateString()} →{" "}
                      {new Date(lease.endDateUtc).toLocaleDateString()} •{" "}
                      {formatCurrency(lease.monthlyRent)} rent •{" "}
                      {formatCurrency(lease.securityDeposit)} deposit •{" "}
                      <span className={`status-badge ${status.className}`}>{status.label}</span>
                    </span>
                  </RowEditButton>
                  {canToggle && (
                    <button
                      type="button"
                      aria-label={`${lease.storedIsActive ? "Deactivate" : "Activate"} lease ${lease.id}`}
                      onClick={() => void toggleActive(lease)}
                      className="row-action-brand"
                    >
                      {lease.storedIsActive ? "Deactivate" : "Activate"}
                    </button>
                  )}
                  <RoleGate allow={["Admin"]}>
                    <button
                      aria-label={`Delete lease ${lease.id}`}
                      onClick={() => setConfirmId(lease.id)}
                      className="row-action"
                    >
                      Delete
                    </button>
                  </RoleGate>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <PaginationControls
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />

      <Modal open={filterOpen} title="Filter leases" onClose={() => setFilterOpen(false)}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            applyFilter();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="field">
              <label htmlFor="lease-filter-unit" className="field-label">
                Unit ID
              </label>
              <input
                id="lease-filter-unit"
                className="field-input"
                type="number"
                min={1}
                placeholder="e.g., 1"
                value={draft.unitId ?? ""}
                onChange={(event) =>
                  updateDraft({
                    unitId: event.target.value ? Number(event.target.value) : undefined,
                  })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="lease-filter-tenant" className="field-label">
                Tenant ID
              </label>
              <input
                id="lease-filter-tenant"
                className="field-input"
                type="number"
                min={1}
                placeholder="e.g., 1"
                value={draft.tenantId ?? ""}
                onChange={(event) =>
                  updateDraft({
                    tenantId: event.target.value ? Number(event.target.value) : undefined,
                  })
                }
              />
            </div>
            <div className="col-span-2 field">
              <label htmlFor="lease-filter-active" className="field-label">
                Status
              </label>
              <select
                id="lease-filter-active"
                className="field-input"
                value={draft.active === undefined ? "" : String(draft.active)}
                onChange={(event) =>
                  updateDraft({
                    active: event.target.value === "" ? undefined : event.target.value === "true",
                  })
                }
              >
                <option value="">Any</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </div>
            <div className="col-span-2 field">
              <label htmlFor="lease-filter-search" className="field-label">
                Search
              </label>
              <input
                id="lease-filter-search"
                className="field-input"
                placeholder="Tenant name, email or unit"
                value={draft.search}
                onChange={(event) => updateDraft({ search: event.target.value })}
              />
            </div>
          </div>
          <div className="mt-3">
            <SortFields
              options={sortOptions}
              value={{ sortBy: draft.sortBy, sortDir: draft.sortDir }}
              onChange={(value) => updateDraft(value)}
            />
          </div>
          <div className="form-actions">
            <Button variant="secondary" type="button" onClick={clearFilter}>
              Clear
            </Button>
            <Button type="submit" aria-label="Apply lease filters">
              Apply
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmId !== null}
        title="Delete lease"
        message="This lease will be permanently removed. This action cannot be undone."
        onConfirm={confirmDelete}
        onCancel={() => setConfirmId(null)}
      />

      <RoleGate allow={["Admin", "Manager"]}>
        <Modal
          open={editing !== null}
          title={editing === "new" ? "Create lease" : "Edit lease"}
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
        </Modal>
      </RoleGate>
    </div>
  );
}
