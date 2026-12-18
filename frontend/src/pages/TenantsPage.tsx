import { useState } from "react";
import {
  useListTenantsQuery,
  useGetTenantQuery,
  useCreateTenantMutation,
  useUpdateTenantMutation,
  useDeleteTenantMutation,
} from "../services/endpoints/tenantsApi";
import type { Tenant, TenantCreate } from "../services/endpoints/tenantsApi";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import RoleGate from "../features/auth/RoleGate";
import { getErrorMessage } from "../lib/errors";
import { runBulkDelete } from "../lib/bulk";
import { useDismissedIds } from "../hooks/useDismissedIds";
import useDownloadCsv from "../hooks/useDownloadCsv";
import { useEditParam } from "../hooks/useEditParam";
import { useDeepLinkEditor } from "../hooks/useDeepLinkEditor";
import useListState from "../hooks/useListState";
import { useSelection } from "../hooks/useSelection";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import RowEditButton from "../components/ui/RowEditButton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import UserAvatar from "../components/ui/UserAvatar";
import PaginationControls from "./PaginationControls";
import SortFields, { type SortValue } from "../components/ui/SortFields";

const emptyForm: TenantCreate = { firstName: "", lastName: "", email: "", phone: "" };

const sortOptions = [
  { value: "createdAt", label: "Created" },
  { value: "lastName", label: "Last name" },
  { value: "firstName", label: "First name" },
  { value: "email", label: "Email" },
] as const;

const defaultSort: SortValue = { sortBy: "createdAt", sortDir: "desc" };
const pageSize = 20;

function TenantFields({
  form,
  setForm,
}: {
  form: TenantCreate;
  setForm: (next: TenantCreate) => void;
}) {
  const update = (key: keyof TenantCreate, value: string) => setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="field">
        <label htmlFor="tenant-firstname" className="field-label">
          First Name
        </label>
        <input
          id="tenant-firstname"
          className="field-input"
          value={form.firstName}
          onChange={(e) => update("firstName", e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="tenant-lastname" className="field-label">
          Last Name
        </label>
        <input
          id="tenant-lastname"
          className="field-input"
          value={form.lastName}
          onChange={(e) => update("lastName", e.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="tenant-email" className="field-label">
          Email
        </label>
        <input
          id="tenant-email"
          className="field-input"
          type="email"
          value={form.email}
          onChange={(e) => update("email", e.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="tenant-phone" className="field-label">
          Phone (optional)
        </label>
        <input
          id="tenant-phone"
          className="field-input"
          value={form.phone ?? ""}
          onChange={(e) => update("phone", e.target.value)}
        />
      </div>
    </div>
  );
}

export default function TenantsPage() {
  const dispatch = useAppDispatch();
  const role = useAppSelector((state) => state.auth.user?.role);
  const canManage = role === "Admin" || role === "Manager";
  const canDelete = role === "Admin";
  const { page, search, sortBy, sortDir, setPage, applyFilters, clearFilters, listParams } =
    useListState({
      pageSize,
      ...defaultSort,
    });
  const [draftSearch, setDraftSearch] = useState(search);
  const [draftSort, setDraftSort] = useState<SortValue>({ sortBy, sortDir });
  const [filterOpen, setFilterOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Tenant | "new" | null>(null);
  const [form, setForm] = useState<TenantCreate>(emptyForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError } = useListTenantsQuery(listParams);
  const { editId, clearEditParam } = useEditParam();
  const { data: deepLinkTenant } = useGetTenantQuery(editId ?? 0, {
    skip: editId === null || !canManage,
  });
  const [createTenant, { isLoading: creating }] = useCreateTenantMutation();
  const [updateTenant, { isLoading: updating }] = useUpdateTenantMutation();
  const [deleteTenant] = useDeleteTenantMutation();
  const { dismiss, isDismissed } = useDismissedIds();
  const { selected, toggle, selectAll, clear } = useSelection(JSON.stringify(listParams));
  const downloadCsv = useDownloadCsv();

  const tenants = (data?.items ?? []).filter((tenant) => !isDismissed(tenant.id));

  const openFilter = () => {
    setDraftSearch(search);
    setDraftSort({ sortBy, sortDir });
    setFilterOpen(true);
  };

  const applyFilter = () => {
    applyFilters({
      search: draftSearch.trim(),
      sortBy: draftSort.sortBy,
      sortDir: draftSort.sortDir,
    });
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraftSearch("");
    setDraftSort(defaultSort);
    clearFilters();
    setFilterOpen(false);
  };

  const openCreate = () => {
    setForm(emptyForm);
    setError("");
    setEditing("new");
  };

  const openEdit = (tenant: Tenant) => {
    if (!canManage) return;
    const { firstName, lastName, email, phone } = tenant;
    setForm({ firstName, lastName, email, phone: phone ?? "" });
    setError("");
    setEditing(tenant);
  };

  const closeEditor = () => {
    setEditing(null);
    setError("");
    clearEditParam();
  };

  useDeepLinkEditor(editId, deepLinkTenant, openEdit);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      if (editing === "new") {
        await createTenant(form).unwrap();
        dispatch(toastAdded("Tenant created", "success"));
      } else if (editing) {
        await updateTenant({ id: editing.id, body: form }).unwrap();
        dispatch(toastAdded("Tenant saved", "success"));
      }
      closeEditor();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save tenant."));
    }
  };

  const confirmDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      if (target.kind === "single") {
        await deleteTenant(target.id).unwrap();
        dismiss(target.id);
        dispatch(toastAdded("Tenant deleted", "success"));
        return;
      }

      const outcome = await runBulkDelete(
        target.ids,
        (id) => deleteTenant(id).unwrap(),
        "tenant",
        "tenants",
      );
      outcome.succeeded.forEach(dismiss);
      clear();
      dispatch(toastAdded(outcome.message, outcome.severity));
    } catch (err) {
      dispatch(
        toastAdded(
          getErrorMessage(
            err,
            target.kind === "single" ? "Failed to delete tenant." : "Failed to delete tenants.",
          ),
          "error",
        ),
      );
    }
  };

  const exportCsv = () => {
    void downloadCsv("tenants", { ...listParams }, "tenants").catch((err) => {
      dispatch(toastAdded(getErrorMessage(err, "Failed to export tenants CSV."), "error"));
    });
  };

  const allSelected = tenants.length > 0 && tenants.every((tenant) => selected.has(tenant.id));
  const pendingCount =
    pendingDelete?.kind === "bulk" ? pendingDelete.ids.length : pendingDelete ? 1 : 0;
  const pendingLabel = pendingCount === 1 ? "tenant" : "tenants";

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Tenants"
        filterLabel="Filter tenants"
        onFilter={openFilter}
        addLabel={canManage ? "Tenant" : undefined}
        onAdd={canManage ? openCreate : undefined}
        actions={
          <Button
            type="button"
            variant="secondary"
            aria-label="Export tenants CSV"
            onClick={exportCsv}
          >
            Export tenants CSV
          </Button>
        }
      />

      {canDelete ? (
        <BulkActionBar
          selectedCount={selected.size}
          allSelected={allSelected}
          onToggleAll={() =>
            allSelected ? clear() : selectAll(tenants.map((tenant) => tenant.id))
          }
          onClear={clear}
          onDelete={() => setPendingDelete({ kind: "bulk", ids: Array.from(selected) })}
        />
      ) : null}

      <div className="panel">
        <h2 className="panel-title">
          <span>Tenants List</span>
          <span aria-hidden="true" className="sort-hint text-muted">
            {sortBy === "createdAt" && sortDir === "desc" ? "Newest first" : "Custom order"}
          </span>
        </h2>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load tenants.</p>
        ) : (
          <ul className="list">
            {tenants.map((tenant) => {
              const rowContent = (
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    name={`${tenant.firstName} ${tenant.lastName}`}
                    seed={tenant.email}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <span className="row-title block truncate">
                      Tenant #{tenant.id} — {tenant.firstName} {tenant.lastName}
                    </span>
                    <span className="row-meta block truncate">
                      {tenant.email} {tenant.phone ? `• ${tenant.phone}` : ""}
                    </span>
                  </div>
                </div>
              );

              return (
                <li key={tenant.id} className="list-row">
                  {canDelete ? (
                    <input
                      type="checkbox"
                      aria-label={`Select tenant ${tenant.firstName} ${tenant.lastName}`}
                      checked={selected.has(tenant.id)}
                      onChange={() => toggle(tenant.id)}
                      className="shrink-0"
                    />
                  ) : null}
                  {canManage ? (
                    <RowEditButton
                      label={`Edit tenant ${tenant.firstName} ${tenant.lastName}`}
                      onClick={() => openEdit(tenant)}
                    >
                      {rowContent}
                    </RowEditButton>
                  ) : (
                    <div className="list-row-content">{rowContent}</div>
                  )}
                  <RoleGate allow={["Admin"]}>
                    <button
                      aria-label={`Delete tenant ${tenant.firstName} ${tenant.lastName}`}
                      onClick={() => setPendingDelete({ kind: "single", id: tenant.id })}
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

      <Modal open={filterOpen} title="Filter tenants" onClose={() => setFilterOpen(false)}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            applyFilter();
          }}
        >
          <div className="field">
            <label htmlFor="tenant-search" className="field-label">
              Search (name or email)
            </label>
            <input
              id="tenant-search"
              className="field-input"
              placeholder="e.g., John or john@demo.com"
              value={draftSearch}
              onChange={(event) => setDraftSearch(event.target.value)}
            />
          </div>
          <div className="mt-3">
            <SortFields options={sortOptions} value={draftSort} onChange={setDraftSort} />
          </div>
          <div className="form-actions">
            <Button variant="secondary" type="button" onClick={clearFilter}>
              Clear
            </Button>
            <Button type="submit" aria-label="Search tenants">
              Apply
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingLabel}`}
        message={`${pendingCount} ${pendingLabel} will be permanently removed. This action cannot be undone.`}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <RoleGate allow={["Admin", "Manager"]}>
        <Modal
          open={editing !== null}
          title={editing === "new" ? "Create tenant" : "Edit tenant"}
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            <TenantFields form={form} setForm={setForm} />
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
                aria-label={editing === "new" ? "Create Tenant" : "Save Tenant"}
              >
                {creating || updating
                  ? "Saving..."
                  : editing === "new"
                    ? "Create Tenant"
                    : "Save Changes"}
              </Button>
            </div>
          </form>
        </Modal>
      </RoleGate>
    </div>
  );
}
