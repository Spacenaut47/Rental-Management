import { useState } from "react";
import HubLink from "../components/hub/HubLink";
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
import ConfirmDialog from "../components/ui/ConfirmDialog";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import PageToolbar from "../components/ui/PageToolbar";
import UserAvatar from "../components/ui/UserAvatar";
import PaginationControls from "./PaginationControls";

const emptyForm: TenantCreate = { firstName: "", lastName: "", email: "", phone: "" };

const defaultSort = { sortBy: "createdAt", sortDir: "desc" } as const;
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
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Tenant | "new" | null>(null);
  const [form, setForm] = useState<TenantCreate>(emptyForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError, refetch } = useListTenantsQuery(listParams);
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

  const clearAll = () => {
    clearFilters();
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

  const columns: DataTableColumn<Tenant>[] = [
    {
      id: "name",
      header: "Name",
      sortable: true,
      sortKey: "lastName",
      cell: (tenant) => (
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar
            name={`${tenant.firstName} ${tenant.lastName}`}
            seed={tenant.email}
            size="sm"
          />
          <div className="min-w-0">
            <HubLink
              entity="tenant"
              id={tenant.id}
              className="rounded-sm font-medium text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
            >
              {tenant.firstName} {tenant.lastName}
            </HubLink>
            <p className="text-xs text-muted">Tenant #{tenant.id}</p>
          </div>
        </div>
      ),
    },
    {
      id: "email",
      header: "Email",
      sortable: true,
      sortKey: "email",
      cell: (tenant) => tenant.email,
    },
    {
      id: "phone",
      header: "Phone",
      hideOnMobile: true,
      cell: (tenant) => tenant.phone || "—",
    },
    {
      id: "createdAt",
      header: "Created",
      sortable: true,
      sortKey: "createdAt",
      hideOnMobile: true,
      cell: (tenant) => (tenant.createdAt ? new Date(tenant.createdAt).toLocaleDateString() : "—"),
    },
    ...(canManage
      ? [
          {
            id: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (tenant: Tenant) => (
              <div className="flex flex-wrap justify-end gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit tenant ${tenant.firstName} ${tenant.lastName}`}
                  onClick={() => openEdit(tenant)}
                >
                  Edit
                </Button>
                <RoleGate allow={["Admin"]}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete tenant ${tenant.firstName} ${tenant.lastName}`}
                    className="text-danger hover:bg-danger-soft"
                    onClick={() => setPendingDelete({ kind: "single", id: tenant.id })}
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
        title="Tenants"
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

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Name or email"
        onClearAll={clearAll}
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

      <DataTable
        title="Tenants List"
        tableLabel="Tenants"
        columns={columns}
        data={tenants}
        sort={{ sortBy, sortDir }}
        onSortChange={(next) => applyFilters(next)}
        selection={
          canDelete
            ? {
                selected,
                onToggle: toggle,
                getRowLabel: (tenant) => `Select tenant ${tenant.firstName} ${tenant.lastName}`,
              }
            : undefined
        }
        isLoading={isLoading}
        isError={isError}
        errorMessage="Failed to load tenants."
        onRetry={() => void refetch()}
        emptyTitle="No tenants found"
        emptyDescription={
          search
            ? "Try a different search term or clear the filters."
            : "Add a tenant to get started."
        }
        emptyActionLabel={canManage ? "Add your first tenant" : undefined}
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
        <FormSheet
          open={editing !== null}
          title={editing === "new" ? "Create tenant" : "Edit tenant"}
          description="Tenant details"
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
        </FormSheet>
      </RoleGate>
    </div>
  );
}
